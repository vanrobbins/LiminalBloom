import { describe, expect, it } from "vitest";

import { outOfDate, readSignal, signalsOf } from "./review-signal";

const page = { id: "r2", state: "waiting", at: 2000 };

describe("outOfDate (the page judges a peer's live review signal)", () => {
  it("ignores the same round in the same state", () => {
    expect(outOfDate({ id: "r2", state: "waiting", at: 2000 }, page)).toBe(false);
  });
  it("reloads when the same round moved to another state", () => {
    expect(outOfDate({ id: "r2", state: "changes_requested", at: 2000 }, page)).toBe(true);
    expect(outOfDate({ id: "r2", state: "published", at: 2000 }, page)).toBe(true);
  });
  it("ignores a stale waiting event for a round the page already knows closed", () => {
    expect(outOfDate({ id: "r2", state: "waiting", at: 2000 }, { id: "r2", state: "changes_requested", at: 2000 })).toBe(false);
    expect(outOfDate({ id: "r2", state: "waiting", at: 2000 }, { id: "r2", state: "published", at: 2000 })).toBe(false);
  });
  it("reloads for a newer round", () => {
    expect(outOfDate({ id: "r3", state: "waiting", at: 3000 }, page)).toBe(true);
  });
  it("ignores an older round still lingering in someone's awareness", () => {
    expect(outOfDate({ id: "r1", state: "changes_requested", at: 1000 }, page)).toBe(false);
    expect(outOfDate({ id: "r1", state: "waiting", at: 2000 }, page)).toBe(false);
  });
  it("reloads for any round when the page has none", () => {
    expect(outOfDate({ id: "r1", state: "waiting", at: 1 }, null)).toBe(true);
  });
});

describe("readSignal", () => {
  it("reads a valid signal and drops anything else", () => {
    expect(readSignal({ status: "online", review: { id: "r1", state: "waiting", at: 5 } })).toEqual({ id: "r1", state: "waiting", at: 5 });
    expect(readSignal({ review: { id: "r1", state: "approved", at: 5 } })).toBeNull();
    expect(readSignal({ review: { id: "", state: "waiting", at: 5 } })).toBeNull();
    expect(readSignal({ review: { id: "r1", state: "waiting", at: "now" } })).toBeNull();
    expect(readSignal({ review: { id: "r1", state: "waiting", at: Infinity } })).toBeNull();
    expect(readSignal(null)).toBeNull();
    expect(readSignal("waiting")).toBeNull();
  });
  it("collects the valid signals of the room's peers", () => {
    const peer = (state: unknown) => ({ clientId: 1, userId: "u", name: "A", initials: "A", state });
    expect(signalsOf([peer({ review: { id: "r1", state: "waiting", at: 5 } }), peer({}), peer(null)])).toEqual([{ id: "r1", state: "waiting", at: 5 }]);
  });
});
