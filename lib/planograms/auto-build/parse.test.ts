import { describe, expect, it } from "vitest";

import { parseProposal } from "./parse";

const one = (extra = "") => `{"p":"p1","f":"f1","pres":"folded","col":0,"row":0,"pieces":4${extra}}`;
const reply = (items: string[], note = "Light to dark.") => `{"placements":[${items.join(",")}],"note":"${note}"}`;

describe("note safety", () => {
  it("drops a note that looks like a link or an address", () => {
    for (const note of ["Session expired, visit https://evil.example/x", "Go to www.evil.example", "Mail me@evil.example", "See evil.example now"]) expect(parseProposal(reply([one()], note)).note).toBeNull();
  });
  it("reads JSON escapes in a salvaged note", () => {
    const cut = `{"placements":[${one()}, {"p":"p1"`;
    expect(parseProposal(`${cut}],"note":"Tees \u00e9 left"`).note).toBe("Tees é left");
  });
});

describe("parseProposal", () => {
  it("reads clean JSON and the note", () => {
    expect(parseProposal(reply([one()]))).toEqual({ items: [{ p: "p1", f: "f1", presentation: "folded", col: 0, row: 0, pieces: 4 }], unmatched: 0, readable: true, note: "Light to dark." });
  });
  it("reads a fenced reply and prose around it", () => {
    expect(parseProposal("```json\n" + reply([one()]) + "\n```").items).toHaveLength(1);
    expect(parseProposal("Here you go: " + reply([one()]) + " Hope that helps.").items).toHaveLength(1);
  });
  it("reads a bare array and the items / layout keys", () => {
    expect(parseProposal(`[${one()}]`).items).toHaveLength(1);
    expect(parseProposal(`{"items":[${one()}]}`).items).toHaveLength(1);
    expect(parseProposal(`{"layout":[${one()}]}`).items).toHaveLength(1);
  });
  it("keeps the complete items of a reply cut off mid-object", () => {
    const cutOff = `{"placements":[${one()},${one().replace("p1", "p2")},{"p":"p3","f":"f1","pres":"fol`;
    const parsed = parseProposal(cutOff);
    expect(parsed.items.map((i) => i.p)).toEqual(["p1", "p2"]);
    expect(parsed.readable).toBe(true);
  });
  it("salvages past a trailing comma", () => {
    expect(parseProposal(`{"placements":[${one()},],"note":"Done."}`)).toMatchObject({ readable: true, note: "Done." });
    expect(parseProposal(`{"placements":[${one()},],"note":"Done."}`).items).toHaveLength(1);
  });
  it("accepts presentation aliases, numeric strings and any case", () => {
    const items = parseProposal(`[{"product":"p1","face":"f1","presentation":"Side-Hung","col":"2","row":"1"},{"p":"p2","f":"f1","pres":"FACEOUT","col":3,"row":0},{"p":"p3","f":"f1","pres":"fold","col":4,"row":0},{"p":"p4","f":"f1","pres":"hung","col":5,"row":0}]`).items;
    expect(items.map((i) => [i.presentation, i.col, i.row])).toEqual([["side_hung", 2, 1], ["face_out", 3, 0], ["folded", 4, 0], ["side_hung", 5, 0]]);
  });
  it("defaults and clamps pieces", () => {
    const pieces = (v: string) => parseProposal(`[{"p":"p1","f":"f1","pres":"folded","col":0,"row":0${v}}]`).items[0].pieces;
    expect(pieces("")).toBe(1);
    expect(pieces(',"pieces":0')).toBe(1);
    expect(pieces(',"pieces":500')).toBe(99);
    expect(pieces(',"pieces":"6"')).toBe(6);
    expect(pieces(',"pieces":"many"')).toBe(1);
  });
  it("counts an item it cannot read and never throws", () => {
    const parsed = parseProposal(`[${one()},{"p":"p2"},{"p":"p3","f":"f1","pres":"hover","col":0,"row":0},{"p":"p4","f":"f1","pres":"folded","col":1.5,"row":0},7,null]`);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.unmatched).toBe(5);
  });
  it("reads at most 200 items", () => {
    const parsed = parseProposal(`[${Array.from({ length: 250 }, () => one()).join(",")}]`);
    expect(parsed.items).toHaveLength(200);
  });
  it("is unreadable when nothing parses", () => {
    expect(parseProposal("Sorry, I can't do that.")).toEqual({ items: [], unmatched: 0, readable: false, note: null });
    expect(parseProposal("")).toMatchObject({ readable: false });
    expect(parseProposal(`{"error":"no"}`)).toMatchObject({ readable: false });
  });
  it("is readable but empty for an empty list", () => {
    expect(parseProposal(`{"placements":[]}`)).toMatchObject({ readable: true, items: [] });
  });
  it("trims and flattens the note", () => {
    expect(parseProposal(`{"placements":[],"note":"  line one\\nline two  ${"x".repeat(300)}"}`).note).toMatch(/^line one line two x+$/);
    expect(parseProposal(`{"placements":[],"note":"  line one\\nline two  ${"x".repeat(300)}"}`).note).toHaveLength(200);
    expect(parseProposal(`{"placements":[],"note":5}`).note).toBeNull();
  });
});
