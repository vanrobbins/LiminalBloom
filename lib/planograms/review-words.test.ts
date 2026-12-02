import { describe, expect, it } from "vitest";

import { agoText, alreadyDecidedText, bannerText, firstLine, outcomeLine, rowStateText, sentLine, shownRound, type RoundWords } from "./review-words";

const NOW = new Date("2026-12-01T12:00:00Z");
const round = (over: Partial<RoundWords> = {}): RoundWords => ({
  state: "waiting",
  sentByName: "Jo",
  sentNote: null,
  decidedByName: null,
  decidedNote: null,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  ...over,
});

describe("agoText", () => {
  it("uses the largest whole unit and a date after a week", () => {
    expect(agoText(new Date("2026-12-01T11:59:40Z"), NOW)).toBe("just now");
    expect(agoText(new Date("2026-12-01T11:55:00Z"), NOW)).toBe("5 min ago");
    expect(agoText(new Date("2026-12-01T10:00:00Z"), NOW)).toBe("2 h ago");
    expect(agoText(new Date("2026-11-28T12:00:00Z"), NOW)).toBe("3 d ago");
    expect(agoText(new Date("2026-11-20T12:00:00Z"), NOW)).toBe("Nov 20");
  });
});

describe("rowStateText", () => {
  it("reads the waiting and sent-back rounds, and nothing else", () => {
    expect(rowStateText(round(), NOW)).toBe("Waiting for review · Jo, 2 h ago");
    expect(rowStateText(round({ state: "changes_requested", decidedByName: "Sam" }), NOW)).toBe("Changes requested · Sam");
    expect(rowStateText(round({ state: "withdrawn" }), NOW)).toBeNull();
    expect(rowStateText(round({ state: "published" }), NOW)).toBeNull();
    expect(rowStateText(null, NOW)).toBeNull();
  });
});

describe("bannerText", () => {
  it("quotes the note when there is one", () => {
    expect(bannerText(round({ sentNote: "Moved denim to eye level" }), NOW)).toBe("Sent for review by Jo, 2 h ago · 'Moved denim to eye level'");
    expect(bannerText(round(), NOW)).toBe("Sent for review by Jo, 2 h ago");
    expect(bannerText(round({ state: "changes_requested", decidedByName: "Sam", decidedNote: "Swap the knit for the tee" }), NOW)).toBe("Changes requested by Sam · 'Swap the knit for the tee'");
    expect(bannerText(round({ state: "published" }), NOW)).toBeNull();
  });
});

describe("history lines", () => {
  it("reads the send", () => {
    expect(sentLine(round({ sentNote: "Fall reset", createdAt: new Date("2026-11-30T15:00:00Z") }))).toBe("Sent by Jo · Nov 30 · Fall reset");
    expect(sentLine(round({ createdAt: new Date("2026-11-30T15:00:00Z") }))).toBe("Sent by Jo · Nov 30");
  });

  it("reads each way a round ends", () => {
    expect(outcomeLine(round())).toBeNull();
    expect(outcomeLine(round({ state: "changes_requested", decidedByName: "Sam", decidedNote: "Too crowded" }))).toBe("Changes requested by Sam · Too crowded");
    expect(outcomeLine(round({ state: "published", decidedByName: "Sam", publishedNumber: 5 }))).toBe("Published as version 5");
    expect(outcomeLine(round({ state: "published", decidedByName: "Sam" }))).toBe("Published by Sam");
    expect(outcomeLine(round({ state: "published", decidedByName: "Sam", publishedNumber: null }))).toBe("Published by Sam");
    expect(outcomeLine(round({ state: "withdrawn", decidedByName: "Jo" }))).toBe("Withdrawn by Jo");
    expect(outcomeLine(round({ state: "ended" }))).toBe("Ended: a new version was published");
  });
});

describe("alreadyDecidedText and firstLine", () => {
  it("tells the loser of a race what happened", () => {
    expect(alreadyDecidedText("published", "Sam")).toBe("Already published by Sam");
    expect(alreadyDecidedText("changes_requested", "Sam")).toBe("Already sent back by Sam");
    expect(alreadyDecidedText("withdrawn", null)).toBe("Already withdrawn");
  });

  it("takes a note's first line", () => {
    expect(firstLine("One\nTwo")).toBe("One");
    expect(firstLine(null)).toBeNull();
    expect(firstLine("")).toBeNull();
  });
});

describe("shownRound", () => {
  const r = (state: RoundWords["state"]) => ({ state });
  it("shows a waiting round, and a sent-back one only while the draft exists", () => {
    expect(shownRound([r("waiting"), r("changes_requested")], true)).toEqual(r("waiting"));
    expect(shownRound([r("changes_requested")], true)).toEqual(r("changes_requested"));
    expect(shownRound([r("changes_requested")], false)).toBeNull();
  });
  it("hides a sent-back round whose draft ended (published or discarded), so a fresh draft shows no old note", () => {
    expect(shownRound([{ state: "changes_requested" as const, draftEnded: true }], true)).toBeNull();
    expect(shownRound([{ state: "changes_requested" as const, draftEnded: false }], true)).not.toBeNull();
  });
  it("shows nothing for a round that ended or none at all", () => {
    for (const state of ["withdrawn", "published", "ended"] as const) expect(shownRound([r(state)], true)).toBeNull();
    expect(shownRound([], true)).toBeNull();
  });
});
