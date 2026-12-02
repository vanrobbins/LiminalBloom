// Who may make, list and turn off public links (0.7.6 spec 4.1): refused without planograms.publish and nothing
// written; not-published and the caps come back as words; turning off twice is fine. The writes are stood in for.

import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  makeShareLink: vi.fn(async () => ({ status: "made", link: { id: "l1", token: "secret", expiresAt: new Date("2026-12-08T00:00:00Z") } }) as unknown),
  turnOffShareLink: vi.fn(async () => "off" as "off" | "already" | "missing"),
  shareLinks: vi.fn(async () => [] as unknown[]),
}));
vi.mock("@/lib/current-member");
vi.mock("@/lib/share/links", async (original) => ({ ...(await original<object>()), makeShareLink: fake.makeShareLink, turnOffShareLink: fake.turnOffShareLink, shareLinks: fake.shareLinks }));

import type { Switch } from "@/lib/access/switches";
import { guardFor, memberWith } from "@/lib/access/test-guard";
import * as currentMember from "@/lib/current-member";

import { makeShareLinkAction, shareLinksAction, turnOffShareLinkAction } from "./share-actions";

let who = memberWith("store_a", []);
const as = (...switches: Switch[]) => {
  who = memberWith("store_a", switches);
};
beforeEach(() => {
  vi.clearAllMocks();
  as();
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => who));
});

const plan = randomUUID();
const link = randomUUID();

describe("share actions", () => {
  it("are refused without planograms.publish and touch nothing", async () => {
    as("planograms.draft");
    expect((await makeShareLinkAction(plan, 7)).status).toBe("forbidden");
    expect((await turnOffShareLinkAction(link)).status).toBe("forbidden");
    expect((await shareLinksAction(plan)).status).toBe("forbidden");
    expect(fake.makeShareLink).not.toHaveBeenCalled();
    expect(fake.turnOffShareLink).not.toHaveBeenCalled();
    expect(fake.shareLinks).not.toHaveBeenCalled();
  });

  it("make: passes the session's store and name, and returns the secret once as plain text", async () => {
    as("planograms.publish");
    const reply = await makeShareLinkAction(plan, 30);
    expect(reply).toEqual({ status: "made", id: "l1", token: "secret", expiresAt: "2026-12-08T00:00:00.000Z" });
    expect(fake.makeShareLink).toHaveBeenCalledWith("store_a", plan, { by: { id: "member-123", name: "Test User" }, days: 30 });
  });

  it("make: refuses a length outside 1, 7, 30 and a bad id", async () => {
    as("planograms.publish");
    expect((await makeShareLinkAction(plan, 14)).status).toBe("refused");
    expect((await makeShareLinkAction("nope", 7)).status).toBe("refused");
    expect(fake.makeShareLink).not.toHaveBeenCalled();
  });

  it("make: says why when refused (not published, caps)", async () => {
    as("planograms.publish");
    fake.makeShareLink.mockResolvedValueOnce({ status: "not-published" });
    expect((await makeShareLinkAction(plan, 7)).status).toBe("not-published");
    fake.makeShareLink.mockResolvedValueOnce({ status: "planogram-cap" });
    expect(await makeShareLinkAction(plan, 7)).toEqual({ status: "planogram-cap", message: "This planogram has 5 public links. Turn one off to make another." });
    fake.makeShareLink.mockResolvedValueOnce({ status: "store-cap" });
    expect(await makeShareLinkAction(plan, 7)).toMatchObject({ status: "store-cap", message: expect.stringContaining("50 public links") });
  });

  it("turn off: is idempotent and reports a missing link", async () => {
    as("planograms.publish");
    expect(await turnOffShareLinkAction(link)).toEqual({ status: "off" });
    fake.turnOffShareLink.mockResolvedValueOnce("already");
    expect(await turnOffShareLinkAction(link)).toEqual({ status: "already" });
    fake.turnOffShareLink.mockResolvedValueOnce("missing");
    expect(await turnOffShareLinkAction(link)).toEqual({ status: "missing" });
    expect(fake.turnOffShareLink).toHaveBeenCalledWith("store_a", link, "Test User");
  });

  it("list: serializes rows without any secret", async () => {
    as("planograms.publish");
    fake.shareLinks.mockResolvedValueOnce([{ id: "l1", createdByName: "Jo", createdAt: new Date(), expiresAt: new Date("2026-12-08T00:00:00Z"), turnedOffAt: null, turnedOffByName: null, lastOpenedAt: null, openCount: 3, active: true }]);
    const reply = await shareLinksAction(plan);
    expect(reply).toEqual({ status: "ok", links: [{ id: "l1", createdByName: "Jo", expiresAt: "2026-12-08T00:00:00.000Z", turnedOffAt: null, turnedOffByName: null, openCount: 3, active: true }] });
  });
});
