import { describe, expect, it } from "vitest";

import { spotKey } from "./adjust";
import { adjustmentLine, capLine, draftEntries, dueLine, emptyZoneLine, keyRows, printedLine, printWidthInches, sourceLine, unpublishedLine } from "./print";
import { combinedBlocks, singleBlock } from "./set-grid";
import type { PlacementView, PlanogramFace, PlanogramScope, SnapshotEntry } from "./types";

const face: PlanogramFace = { faceId: "f1", fixtureId: "fx", fixtureName: "Table 1", fixtureType: "table", side: "top", setSide: null, label: "Top", columns: 12, rows: 3 };
const entry = (over: Partial<SnapshotEntry>): SnapshotEntry => ({ faceId: "f1", faceLabel: "Top", side: "top", fixtureId: "fx", fixtureName: "Table 1", productId: "p", productName: "Pant", styleNumber: "S1", presentation: "folded", col: 0, row: 0, colSpan: 2, rowSpan: 1, pieceCount: 3, depth: 0, ...over });

describe("header words", () => {
  it("reads by source, the date in store time", () => {
    expect(sourceLine({ kind: "published", version: 4, publishedAt: "2026-11-29T03:00:00Z" }, "America/Los_Angeles")).toBe("Version 4 · published Nov 28");
    expect(sourceLine({ kind: "past", version: 2 }, "UTC")).toBe("Version 2 · past version");
    expect(sourceLine({ kind: "draft" }, "UTC")).toBe("Draft · not on the floor yet");
  });
  it("words the Quick Adjust, due date, footer and zone lines", () => {
    expect(adjustmentLine("2026-11-30T20:00:00Z", "UTC")).toBe("Includes Quick Adjust from Nov 30");
    expect(adjustmentLine(null, "UTC")).toBeNull();
    expect(dueLine("2026-12-12")).toBe("Due Dec 12");
    expect(dueLine(null)).toBeNull();
    expect(printedLine(new Date("2026-12-01T05:00:00Z"), "America/Los_Angeles")).toBe("Printed Nov 30, 2026 · liminalbloom.app");
    expect(unpublishedLine(["Back table", "Window rack"])).toBe("Not published yet: Back table, Window rack");
    expect(unpublishedLine([])).toBeNull();
    expect(emptyZoneLine("Denim")).toBe("Nothing in Denim is published yet.");
    expect(capLine(20, 31)).toBe("Showing the first 20 of 31 planograms.");
  });
});

describe("keyRows", () => {
  it("sorts by row, then column, then nearer the front", () => {
    const rows = keyRows([entry({ productName: "C", row: 1, col: 0 }), entry({ productName: "B", row: 0, col: 4 }), entry({ productName: "A2", row: 0, col: 0, depth: 1 }), entry({ productName: "A1", row: 0, col: 0, depth: 0 })], [face], {});
    expect(rows.map((r) => r.product)).toEqual(["A1", "A2", "B", "C"]);
  });
  it("marks a Quick Adjust spot and a sold-out product, only when marking is on", () => {
    const e = entry({ productId: "x" });
    const looks = { x: { imageKey: null, categoryName: "Pants", colorWord: "Black", status: "sold_out" as const } };
    const [on] = keyRows([e], [face], looks, new Set([spotKey(e)]), true);
    expect(on).toMatchObject({ adjusted: true, soldOut: true, style: "S1 · Black", presentation: "Folded", pieces: 3 });
    const [off] = keyRows([e], [face], looks);
    expect(off).toMatchObject({ adjusted: false, soldOut: false });
  });
  it("keeps to the unit's faces and names the face when there are several", () => {
    const other = { ...face, faceId: "f2", label: "Front table" };
    const rows = keyRows([entry({ faceId: "f2", productName: "Low" }), entry({ productName: "Up" }), entry({ faceId: "gone" })], [face, other], {});
    expect(rows.map((r) => r.product)).toEqual(["Up", "Low"]);
    expect(rows[1].cell.startsWith("Front table")).toBe(true);
  });
});

describe("draftEntries and width", () => {
  it("gives the draft's rows the face's names, and drops a row on a face that is gone", () => {
    const scope: PlanogramScope = { fixtureId: "fx", fixtureName: "Table 1", isSet: false, faces: [face] };
    const rows = [{ id: "r", faceId: "f1", productId: "p", productName: "Pant", styleNumber: null, presentation: "folded", col: 0, row: 0, colSpan: 1, rowSpan: 1, pieceCount: 1, version: 1, depth: 0 }, { id: "q", faceId: "zz" }] as unknown as PlacementView[];
    const out = draftEntries(rows, scope);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ faceLabel: "Top", fixtureName: "Table 1", productName: "Pant" });
  });
  it("prints full width, narrower for a tall face", () => {
    expect(printWidthInches({ width: 12, height: 6 })).toBe(10);
    expect(printWidthInches({ width: 6, height: 12 })).toBe(2.7);
    expect(printWidthInches({ width: 0, height: 0 })).toBe(10);
  });
  it("prints a scaled layout by its drawn height, which already holds the row scale", () => {
    const bay = (faceId: string, rows: number): PlanogramFace => ({ faceId, fixtureId: "fx", fixtureName: "Bay", fixtureType: "wall_bay", side: "front", setSide: null, label: faceId, columns: 8, rows, fixtureHeight: 84 });
    // A 7 ft bay of 5 levels: 8 wide, 14 drawn tall (rows of 2.8): 5.4 in tall at 8/14 of that, not narrowed again by the 1.4 scale.
    const one = singleBlock(bay("a", 5));
    expect([one.width, one.height]).toEqual([8, expect.closeTo(14)]);
    expect(printWidthInches(one)).toBe(3.09);
    // A run of a 4- and a 5-level bay: 17 wide (a one-unit gap) and the same 14 tall.
    const run = combinedBlocks({ isRun: true, faces: [bay("a", 4), bay("b", 5)] });
    expect(run.width).toBe(17);
    expect(printWidthInches(run)).toBe(6.56);
  });
});
