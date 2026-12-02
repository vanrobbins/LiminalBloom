import { describe, expect, it } from "vitest";

import { draftsCutoff, draftStatus, yourDrafts, type OwnRound } from "./your-drafts";

const NOW = new Date("2026-12-01T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const round = (over: Partial<OwnRound> & { id: string }): OwnRound => ({
  fixtureId: `f-${over.id}`,
  fixtureName: `Rack ${over.id}`,
  kind: "planogram",
  state: "changes_requested",
  decidedByName: "Sam",
  decidedAt: daysAgo(1),
  createdAt: daysAgo(2),
  resent: false,
  draftEnded: false,
  ...over,
});

describe("yourDrafts (0.7.5 spec §5.3)", () => {
  it("drops a sent-back round whose draft was published or discarded", () => {
    expect(yourDrafts([round({ id: "x", draftEnded: true })], NOW)).toEqual([]);
  });

  it("keeps a round that came back 13 days ago and drops one from 15 days ago", () => {
    const rows = yourDrafts([round({ id: "13", decidedAt: daysAgo(13) }), round({ id: "15", decidedAt: daysAgo(15) })], NOW);
    expect(rows.map((r) => r.id)).toEqual(["13"]);
  });

  it("drops a round sent again since", () => {
    expect(yourDrafts([round({ id: "a", resent: true }), round({ id: "b" })], NOW).map((r) => r.id)).toEqual(["b"]);
  });

  it("keeps a waiting round however old, and says which each row is", () => {
    const rows = yourDrafts([round({ id: "w", state: "waiting", decidedAt: null, decidedByName: null, createdAt: daysAgo(40) }), round({ id: "c" })], NOW);
    expect(rows.map((r) => [r.id, r.status])).toEqual([
      ["c", "Changes requested · Sam"],
      ["w", "Waiting for review"],
    ]);
  });

  it("shows nothing for withdrawn, published or ended rounds", () => {
    expect(yourDrafts((["withdrawn", "published", "ended"] as const).map((state) => round({ id: state, state })), NOW)).toEqual([]);
  });

  it("lists the newest first, at most five, and carries the kind and fixture", () => {
    const many = Array.from({ length: 7 }, (_, i) => round({ id: `${i}`, createdAt: daysAgo(i + 1), kind: i === 0 ? "adjustment" : "planogram" }));
    const rows = yourDrafts(many, NOW);
    expect(rows.map((r) => r.id)).toEqual(["0", "1", "2", "3", "4"]);
    expect(rows[0]).toEqual({ id: "0", fixtureId: "f-0", fixtureName: "Rack 0", kind: "adjustment", status: "Changes requested · Sam" });
  });

  it("names a reviewer who is gone, and puts the cutoff 14 days back", () => {
    expect(draftStatus({ state: "changes_requested", decidedByName: null })).toBe("Changes requested · a reviewer");
    expect(draftsCutoff(NOW)).toEqual(daysAgo(14));
  });
});
