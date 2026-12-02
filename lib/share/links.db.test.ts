// Making, listing and turning off share links against the dev database (0.7.6 spec §3, §4.1, §8).

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramShareLinks } from "@/db/schema";
import { dropStores } from "@/lib/products/test-stores";

import { makeShareLink, shareLinks, turnOffShareLink } from "./links";
import { lookShareLink } from "./lookup";
import { endedLink, publishedWithId, secondPublished, seedLink, unpublishedPlanogram } from "./test-share";
import { hashToken } from "./token";

afterAll(dropStores);

const JO = { id: null, name: "Jo" };
const rowsOf = (planogramId: string) => db.select().from(planogramShareLinks).where(eq(planogramShareLinks.planogramId, planogramId));

describe("makeShareLink", () => {
  it("makes a link that opens, ending in the days asked, storing only the hash", async () => {
    const s = await publishedWithId("sl-make");
    const made = await makeShareLink(s.store, s.planogramId, { by: JO, days: 7 });
    if (made.status !== "made") throw new Error(made.status);
    expect(made.link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const days = (made.link.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
    const [row] = await rowsOf(s.planogramId);
    expect(row).toMatchObject({ id: made.link.id, tokenHash: hashToken(made.link.token), createdByName: "Jo", openCount: 0, turnedOffAt: null });
    expect(JSON.stringify(row)).not.toContain(made.link.token);
    expect(await lookShareLink(made.link.token)).toMatchObject({ linkId: made.link.id, storeId: s.store, planogramId: s.planogramId });
  });

  it("refuses a planogram with no published version", async () => {
    const s = await publishedWithId("sl-unpub");
    const other = await unpublishedPlanogram(s.store);
    expect(await makeShareLink(s.store, other, { by: JO, days: 1 })).toEqual({ status: "not-published" });
    expect(await rowsOf(other)).toHaveLength(0);
  });

  it("holds 5 active per planogram; a turned-off link frees a place", async () => {
    const s = await publishedWithId("sl-cap5");
    const first = await seedLink(s.store, s.planogramId);
    for (let i = 0; i < 4; i++) expect((await makeShareLink(s.store, s.planogramId, { by: JO, days: 7 })).status).toBe("made");
    expect(await makeShareLink(s.store, s.planogramId, { by: JO, days: 7 })).toEqual({ status: "planogram-cap" });
    expect(await rowsOf(s.planogramId)).toHaveLength(5);
    expect(await turnOffShareLink(s.store, first.id, "Sam")).toBe("off");
    expect((await makeShareLink(s.store, s.planogramId, { by: JO, days: 7 })).status).toBe("made");
  });

  it("does not count ended links against the cap", async () => {
    const s = await publishedWithId("sl-cap-ended");
    for (let i = 0; i < 5; i++) await endedLink(s.store, s.planogramId, 10, 2);
    expect((await makeShareLink(s.store, s.planogramId, { by: JO, days: 1 })).status).toBe("made");
  });

  it("holds 50 active per store, across planograms", async () => {
    const s = await publishedWithId("sl-cap50");
    const other = await secondPublished(s.store);
    for (let i = 0; i < 50; i++) await seedLink(s.store, s.planogramId);
    expect(await makeShareLink(s.store, other, { by: JO, days: 7 })).toEqual({ status: "store-cap" });
    const [any] = await rowsOf(s.planogramId);
    await db.update(planogramShareLinks).set({ turnedOffAt: new Date(), turnedOffByName: "Sam" }).where(eq(planogramShareLinks.id, any.id));
    expect((await makeShareLink(s.store, other, { by: JO, days: 7 })).status).toBe("made");
  }, 30_000);

  it("holds the cap when two calls race at the edge", async () => {
    const s = await publishedWithId("sl-race");
    for (let i = 0; i < 4; i++) await seedLink(s.store, s.planogramId);
    const replies = await Promise.all([makeShareLink(s.store, s.planogramId, { by: JO, days: 7 }), makeShareLink(s.store, s.planogramId, { by: JO, days: 7 })]);
    expect(replies.map((r) => r.status).sort()).toEqual(["made", "planogram-cap"]);
    expect(await rowsOf(s.planogramId)).toHaveLength(5);
  });
});

describe("turnOffShareLink", () => {
  it("turns off once, then says already without changing who did it", async () => {
    const s = await publishedWithId("sl-off");
    const link = await seedLink(s.store, s.planogramId);
    expect(await turnOffShareLink(s.store, link.id, "Sam")).toBe("off");
    expect(await turnOffShareLink(s.store, link.id, "Pat")).toBe("already");
    const [row] = await rowsOf(s.planogramId);
    expect(row.turnedOffByName).toBe("Sam");
    expect(await lookShareLink(link.token)).toBeNull();
  });

  it("does not reach another store's link", async () => {
    const a = await publishedWithId("sl-off-a");
    const b = await publishedWithId("sl-off-b");
    const link = await seedLink(a.store, a.planogramId);
    expect(await turnOffShareLink(b.store, link.id, "Sam")).toBe("missing");
    expect(await lookShareLink(link.token)).not.toBeNull();
  });
});

describe("shareLinks", () => {
  it("lists active links and ones that ended in the last 30 days, never the hash", async () => {
    const s = await publishedWithId("sl-list");
    const active = await seedLink(s.store, s.planogramId, { createdByName: "Jo" });
    const off = await seedLink(s.store, s.planogramId);
    await turnOffShareLink(s.store, off.id, "Sam");
    const expired = await endedLink(s.store, s.planogramId, 10, 3);
    const old = await endedLink(s.store, s.planogramId, 60, 40);
    const rows = await shareLinks(s.store, s.planogramId);
    expect(rows.map((r) => r.id).sort()).toEqual([active.id, off.id, expired.id].sort());
    expect(rows.find((r) => r.id === active.id)).toMatchObject({ active: true, createdByName: "Jo", openCount: 0, turnedOffAt: null });
    expect(rows.find((r) => r.id === off.id)).toMatchObject({ active: false, turnedOffByName: "Sam" });
    expect(rows.find((r) => r.id === expired.id)).toMatchObject({ active: false });
    expect(rows.map((r) => r.id)).not.toContain(old.id);
    const text = JSON.stringify(rows);
    expect(text).not.toContain(hashToken(active.token));
    expect(text).not.toContain(active.token);
    expect(Object.keys(rows[0]).sort()).toEqual(["active", "createdAt", "createdByName", "expiresAt", "id", "lastOpenedAt", "openCount", "turnedOffAt", "turnedOffByName"]);
  });

  it("keeps links of other planograms and stores out", async () => {
    const a = await publishedWithId("sl-list-a");
    const b = await publishedWithId("sl-list-b");
    await seedLink(b.store, b.planogramId);
    expect(await shareLinks(a.store, a.planogramId)).toEqual([]);
    expect(await shareLinks(a.store, b.planogramId)).toEqual([]);
  });
});
