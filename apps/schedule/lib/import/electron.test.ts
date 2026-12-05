import { describe, expect, it } from "vitest";

import { NOT_FROM_APP, parseElectron } from "./electron";
import { sampleDay } from "./fixtures";

const parse = (value: unknown) => parseElectron(typeof value === "string" ? value : JSON.stringify(value));

describe("parseElectron", () => {
  it("reads a saved day", () => {
    const r = parse(sampleDay());
    expect(r.ok && r.file.week).toBe("2026-03-02");
    expect(r.ok && r.file.slots).toHaveLength(4);
    expect(r.ok && r.file.cells.e2.s1).toEqual({ label: "Refold wall", cat: "c1", span: 3, note: "front" });
    expect(r.ok && r.file.dropped).toBe(1); // the Doors note band
  });

  it("refuses text that is not JSON, a template, and a file without slots or employees", () => {
    expect(parse("{nope")).toEqual({ ok: false, error: NOT_FROM_APP });
    expect(parse({ ...sampleDay(), cells: undefined, week: undefined })).toEqual({ ok: false, error: NOT_FROM_APP });
    expect(parse({ ...sampleDay(), slots: undefined })).toEqual({ ok: false, error: NOT_FROM_APP });
    expect(parse({ ...sampleDay(), employees: "x" })).toEqual({ ok: false, error: NOT_FROM_APP });
    expect(parse([])).toEqual({ ok: false, error: NOT_FROM_APP });
  });

  it("reads older files: text is the label, color is ignored, empty and null cells are dropped", () => {
    const r = parse(sampleDay({ cells: { e1: { s1: { text: "Old label", color: "#fff", span: 1 }, s2: null, s3: { label: "  " } } }, groupCells: undefined }));
    expect(r.ok && r.file.cells.e1).toEqual({ s1: { label: "Old label", cat: null, span: 1, note: "" } });
    expect(r.ok && r.file.groupCells).toEqual({});
  });

  it("accepts numeric ids and a missing or odd week, and joins a list of priorities", () => {
    const r = parse(sampleDay({ week: "Monday", priorities: ["One", " Two "], slots: [{ id: 1, start: "09:00", end: "10:00" }], employees: [{ id: 7, name: "Emery", role: "x", startSlotId: 1 }], cells: { 7: { 1: { label: "A", span: 0 } } } }));
    expect(r.ok && r.file.week).toBeNull();
    expect(r.ok && r.file.priorities).toBe("One; Two");
    expect(r.ok && r.file.cells["7"]["1"].span).toBe(1);
  });
});
