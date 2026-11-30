import { describe, expect, it } from "vitest";

import type { Peer } from "@/lib/realtime/types";

import { mergePeople, ownPresence, parsePresence } from "./merge";

const MIN = 60_000;
const NOW = 1_000_000_000;

function peer(clientId: number, userId: string, state: unknown, name = `Name ${userId}`): Peer {
  return { clientId, userId, name, initials: userId.slice(0, 2).toUpperCase(), state };
}
const visible = (extra: object = {}) => ({ status: "online", statusText: null, page: "people", hidden: false, ...extra });
const hiddenFor = (min: number, extra: object = {}) => visible({ hidden: true, hiddenSince: NOW - min * MIN, ...extra });

describe("mergePeople", () => {
  it("counts several tabs of one person once", () => {
    const out = mergePeople([peer(1, "a", visible()), peer(2, "a", visible({ page: "planogram" })), peer(3, "b", visible())], NOW);
    expect(out.map((p) => p.userId)).toEqual(["a", "b"]);
    expect(out[0].tabs).toBe(2);
  });

  it("shows away when every tab has been hidden 5 minutes", () => {
    const out = mergePeople([peer(1, "a", hiddenFor(5)), peer(2, "a", hiddenFor(9))], NOW);
    expect(out[0].status).toBe("away");
  });

  it("stays online when hidden under 5 minutes, or when one tab is visible", () => {
    expect(mergePeople([peer(1, "a", hiddenFor(4))], NOW)[0].status).toBe("online");
    expect(mergePeople([peer(1, "a", hiddenFor(30)), peer(2, "a", visible())], NOW)[0].status).toBe("online");
  });

  it("shows chosen away, and does not override dnd with auto-away", () => {
    expect(mergePeople([peer(1, "a", visible({ status: "away" }))], NOW)[0].status).toBe("away");
    const dnd = mergePeople([peer(1, "a", hiddenFor(60, { status: "dnd", statusText: "focus" }))], NOW)[0];
    expect(dnd.status).toBe("dnd");
    expect(dnd.statusText).toBe("focus");
  });

  it("shows the status of the tab chosen last, so an old do not disturb does not stick", () => {
    const old = visible({ status: "dnd", statusText: "focus", statusAt: NOW - 60 * MIN });
    const fresh = visible({ status: "online", statusText: null, statusAt: NOW - MIN });
    expect(mergePeople([peer(1, "a", old), peer(2, "a", fresh)], NOW)[0]).toMatchObject({ status: "online", statusText: null });
    expect(mergePeople([peer(1, "a", fresh), peer(2, "a", old)], NOW)[0]).toMatchObject({ status: "online", statusText: null });
    const newDnd = visible({ status: "dnd", statusText: "focus", statusAt: NOW });
    expect(mergePeople([peer(1, "a", fresh), peer(2, "a", newDnd)], NOW)[0]).toMatchObject({ status: "dnd", statusText: "focus" });
  });

  it("applies the auto-away rules to the status of the newest tab", () => {
    const hiddenAway = hiddenFor(9, { statusAt: NOW - MIN });
    expect(mergePeople([peer(1, "a", hiddenAway), peer(2, "a", hiddenFor(9, { status: "dnd", statusAt: NOW - 30 * MIN }))], NOW)[0].status).toBe("away");
    expect(mergePeople([peer(1, "a", hiddenFor(9, { status: "dnd", statusAt: NOW }))], NOW)[0].status).toBe("dnd");
  });

  it("without times, still takes the first tab that is not plain online", () => {
    expect(mergePeople([peer(1, "a", visible()), peer(2, "a", visible({ status: "away" }))], NOW)[0].status).toBe("away");
  });

  it("reads statusAt as a number only, and publishes it", () => {
    expect(parsePresence({ statusAt: "soon" }).statusAt).toBeUndefined();
    expect(parsePresence({ statusAt: 5 }).statusAt).toBe(5);
    expect(ownPresence({ status: "online", statusText: null, statusAt: 7, page: "people", hidden: false }).statusAt).toBe(7);
  });

  it("takes identity from the Peer even when the payload lies", () => {
    const lying = visible({ userId: "boss", name: "The Boss", initials: "TB" });
    const [p] = mergePeople([peer(1, "a", lying, "Real Name")], NOW);
    expect(p).toMatchObject({ userId: "a", name: "Real Name", initials: "A" });
  });

  it("shows an invalid status as online with no text", () => {
    const [p] = mergePeople([peer(1, "a", { status: "busy", statusText: "hello", page: "people", hidden: false })], NOW);
    expect(p).toMatchObject({ status: "online", statusText: null });
  });
});

describe("parsePresence", () => {
  it("falls back to safe defaults for junk", () => {
    for (const junk of [null, undefined, 5, "x", []]) {
      expect(parsePresence(junk)).toMatchObject({ status: "online", statusText: null, page: "people", hidden: false });
    }
  });

  it("drops text over 60 characters along with the status", () => {
    expect(parsePresence({ status: "dnd", statusText: "x".repeat(61) })).toMatchObject({ status: "online", statusText: null });
  });

  it("keeps a good drag and drops a malformed one", () => {
    const drag = { placementId: "p", col: 1, row: 2, colSpan: 1, rowSpan: 1 };
    expect(parsePresence({ drag }).drag).toEqual(drag);
    expect(parsePresence({ drag: { placementId: "p" } }).drag).toBeUndefined();
  });
});

describe("ownPresence", () => {
  it("round-trips through parsePresence and omits hiddenSince while visible", () => {
    const own = ownPresence({ status: "away", statusText: "lunch", page: "planogram", hidden: false, hiddenSince: 5, selection: "s1" });
    expect(own.hiddenSince).toBeUndefined();
    expect(parsePresence(own)).toEqual(own);
  });
});
