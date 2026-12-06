// For any faces and any junk the model might send, what `checkProposal` accepts fits and shares no cell with anything else.

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { checkPlacement, type Neighbour } from "../rules";
import type { PlanogramFace, ProductFit } from "../types";
import { checkProposal } from "./check";
import type { ParsedItem } from "./parse";
import { cellsOverlap } from "@/lib/products/placement";

const types = ["table", "wall_bay", "rack", "frame_rack"] as const;
const faceArb = fc.record({ type: fc.constantFrom(...types), columns: fc.integer({ min: 2, max: 14 }), rows: fc.integer({ min: 1, max: 8 }) });
const fitArb = fc.record({ w: fc.integer({ min: 1, max: 5 }), h: fc.integer({ min: 1, max: 5 }) });
const itemArb = fc.record({ p: fc.integer({ min: 1, max: 6 }), pres: fc.constantFrom("side_hung", "face_out", "folded"), col: fc.integer({ min: -2, max: 16 }), row: fc.integer({ min: -2, max: 10 }), pieces: fc.integer({ min: 1, max: 99 }) });

describe("checkProposal, any input", () => {
  it("accepts only rows that pass checkPlacement against each other and the kept rows, and never share a cell", () => {
    fc.assert(
      fc.property(faceArb, fc.array(fitArb, { minLength: 6, maxLength: 6 }), fc.array(itemArb, { maxLength: 40 }), (f, sizes, items) => {
        const face: PlanogramFace = { faceId: "F", fixtureId: "x", fixtureName: "x", fixtureType: f.type, side: "front", setSide: null, label: "Front", columns: f.columns, rows: f.rows };
        const fits = new Map<string, ProductFit>(sizes.map((s, i) => [`P${i + 1}`, { id: `P${i + 1}`, name: `N${i + 1}`, styleNumber: null, footprints: { side_hung: { columns: s.w, rows: s.h }, face_out: { columns: s.w, rows: s.h }, folded: { columns: s.w, rows: s.h } } }]));
        const kept: Neighbour[] = [{ id: "k", faceId: "F", productName: "Kept", presentation: "face_out", col: 0, row: 0, colSpan: 1, rowSpan: 1 }];
        const parsed: ParsedItem[] = items.map((i) => ({ p: `p${i.p}`, f: "f1", presentation: i.pres as ParsedItem["presentation"], col: i.col, row: i.row, pieces: i.pieces }));
        const out = checkProposal({ items: parsed, faceByRef: new Map([["f1", "F"]]), productByRef: new Map([...fits.keys()].map((id, i) => [`p${i + 1}`, id])), faces: [face], faceIds: ["F"], kept, fits, productIds: [...fits.keys()] });
        const rows = out.placements;
        rows.forEach((r, i) => {
          const others = [...kept, ...rows.filter((_, j) => j !== i).map((o) => ({ ...o, id: o.key, productName: "x" }))];
          expect(checkPlacement({ ...r, id: null }, others, [face])).toBeNull();
          for (const o of others) expect(cellsOverlap(r, o)).toBe(false);
        });
      }),
      { numRuns: 200 },
    );
  });
});
