import { describe, expect, it, vi } from "vitest";

import { createFakeHub } from "./fake";

const ada = { userId: "u-ada", name: "Ada", initials: "A" };
const bo = { userId: "u-bo", name: "Bo", initials: "B" };

describe("fake hub", () => {
  it("shows a write in A to B", () => {
    const hub = createFakeHub();
    const a = hub.join(ada, { canWrite: true });
    const b = hub.join(bo, { canWrite: true });
    expect(a.transact((d) => d.getMap("m").set("k", "v"))).toBe(true);
    expect(b.doc.getMap("m").get("k")).toBe("v");
  });

  it("brings a late joiner up to date", () => {
    const hub = createFakeHub();
    hub.join(ada, { canWrite: true }).transact((d) => d.getMap("m").set("k", 1));
    expect(hub.join(bo, { canWrite: false }).doc.getMap("m").get("k")).toBe(1);
  });

  it("shows A's awareness to B as a peer with A's identity", () => {
    const hub = createFakeHub();
    const a = hub.join(ada, { canWrite: true });
    const b = hub.join(bo, { canWrite: true });
    const seen = vi.fn();
    b.onPeers(seen);
    a.awareness.setLocalState({ userId: "liar", selection: "p1" });
    expect(seen).toHaveBeenCalled();
    expect(b.peers()).toEqual([{ clientId: a.doc.clientID, ...ada, state: { userId: "liar", selection: "p1" } }]);
    expect(a.peers().map((p) => p.userId)).toEqual(["u-bo"]);
  });

  it("refuses a write on a read-only connection", () => {
    const hub = createFakeHub();
    const a = hub.join(ada, { canWrite: true });
    const b = hub.join(bo, { canWrite: false });
    const fn = vi.fn();
    expect(b.transact(fn)).toBe(false);
    expect(fn).not.toHaveBeenCalled();
    expect(a.doc.getMap("m").size).toBe(0);
  });

  it("removes a peer on leave and tells the others", () => {
    const hub = createFakeHub();
    const a = hub.join(ada, { canWrite: true });
    const b = hub.join(bo, { canWrite: true });
    const seen = vi.fn();
    a.onPeers(seen);
    b.leave();
    expect(a.peers()).toEqual([]);
    expect(seen).toHaveBeenCalled();
  });

  it("setStatus changes every room's status and notifies", () => {
    const hub = createFakeHub();
    const a = hub.join(ada, { canWrite: true });
    const seen = vi.fn();
    a.onStatus(seen);
    hub.setStatus("paused");
    expect(a.status()).toBe("paused");
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
