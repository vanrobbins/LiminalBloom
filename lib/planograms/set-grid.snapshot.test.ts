// Today's numbers (0.7.8) for single faces and table sets, in cells (a column is one cell wide;
// `cellsTall` is how many cells tall a y span draws). The per-rack row scale (0.7.9 F-P1) must
// change a run of racks only: these stay as they are.

import { describe, expect, it } from "vitest";

import { cellAt, setBlocks, singleBlock, spanRect, type GridLayout, type Rect } from "./set-grid";
import type { PlanogramFace } from "./types";

const face = (over: Partial<PlanogramFace> = {}): PlanogramFace => ({
  faceId: "f", fixtureId: "x", fixtureName: "Wall", fixtureType: "wall_bay", side: "front", setSide: null, label: "Front", columns: 8, rows: 5, fixtureHeight: 84, ...over,
});

const cellsTall = (_layout: GridLayout, rect: Rect) => rect.height;
const drawn = (layout: GridLayout, rect: Rect) => [rect.x, rect.y, rect.width, cellsTall(layout, rect)].map((n) => Math.round(n * 1000) / 1000);

/** Every row's cell round-trips through its centre; returns the drawn rect of each row. */
function rows(layout: GridLayout) {
  return layout.blocks.flatMap((b) =>
    Array.from({ length: b.rows }, (_, row) => {
      const rect = spanRect(b, { col: 0, row, colSpan: 1, rowSpan: 1 });
      const hit = cellAt(layout.blocks, rect.x + rect.width / 2, rect.y + rect.height / 2);
      expect(hit).toEqual({ faceId: b.faceId, col: 0, row });
      return drawn(layout, rect);
    }),
  );
}

describe("single faces and table sets keep their numbers", () => {
  it("a 7 ft bay of 5 levels", () => {
    const layout = singleBlock(face());
    expect({ w: layout.width, whole: drawn(layout, { x: 0, y: 0, width: layout.width, height: layout.height }), rows: rows(layout) }).toMatchInlineSnapshot(`
      {
        "rows": [
          [
            0,
            0,
            1,
            2.8,
          ],
          [
            0,
            2.8,
            1,
            2.8,
          ],
          [
            0,
            5.6,
            1,
            2.8,
          ],
          [
            0,
            8.4,
            1,
            2.8,
          ],
          [
            0,
            11.2,
            1,
            2.8,
          ],
        ],
        "w": 8,
        "whole": [
          0,
          0,
          8,
          14,
        ],
      }
    `);
  });

  it("a 6 ft bay of 3 levels, a 5 ft rail row, and a 12 in row", () => {
    const grids = [face({ fixtureHeight: 72, rows: 3 }), face({ fixtureHeight: 120, rows: 1 }), face({ fixtureHeight: 60 }), face({ fixtureHeight: null })].map(singleBlock);
    expect(grids.map(rows)).toMatchInlineSnapshot(`
      [
        [
          [
            0,
            0,
            1,
            4,
          ],
          [
            0,
            4,
            1,
            4,
          ],
          [
            0,
            8,
            1,
            4,
          ],
        ],
        [
          [
            0,
            0,
            1,
            20,
          ],
        ],
        [
          [
            0,
            0,
            1,
            2,
          ],
          [
            0,
            2,
            1,
            2,
          ],
          [
            0,
            4,
            1,
            2,
          ],
          [
            0,
            6,
            1,
            2,
          ],
          [
            0,
            8,
            1,
            2,
          ],
        ],
        [
          [
            0,
            0,
            1,
            2,
          ],
          [
            0,
            2,
            1,
            2,
          ],
          [
            0,
            4,
            1,
            2,
          ],
          [
            0,
            6,
            1,
            2,
          ],
          [
            0,
            8,
            1,
            2,
          ],
        ],
      ]
    `);
  });

  it("a table set joins its tops on square cells", () => {
    const top = (faceId: string, setSide: PlanogramFace["setSide"], columns: number, depth: number) =>
      face({ faceId, side: "top", fixtureType: "table", setSide, fixtureHeight: 30, columns, rows: depth });
    const layout = setBlocks([top("u", null, 8, 3), top("f", "front", 6, 2), top("b", "back", 4, 2), top("l", "left", 6, 2), top("r", "right", 4, 3)]);
    expect({ size: [layout.width, layout.height], blocks: layout.blocks.map((b) => [b.faceId, ...drawn(layout, b)]), rows: rows(layout) }).toMatchInlineSnapshot(`
      {
        "blocks": [
          [
            "u",
            5,
            5,
            8,
            6,
          ],
          [
            "b",
            7,
            0,
            4,
            4,
          ],
          [
            "f",
            6,
            12,
            6,
            4,
          ],
          [
            "l",
            0,
            5,
            4,
            6,
          ],
          [
            "r",
            14,
            6,
            6,
            4,
          ],
        ],
        "rows": [
          [
            5,
            5,
            1,
            2,
          ],
          [
            5,
            7,
            1,
            2,
          ],
          [
            5,
            9,
            1,
            2,
          ],
          [
            7,
            0,
            1,
            2,
          ],
          [
            7,
            2,
            1,
            2,
          ],
          [
            6,
            12,
            1,
            2,
          ],
          [
            6,
            14,
            1,
            2,
          ],
          [
            2,
            5,
            2,
            1,
          ],
          [
            0,
            5,
            2,
            1,
          ],
          [
            18,
            6,
            2,
            1,
          ],
          [
            16,
            6,
            2,
            1,
          ],
          [
            14,
            6,
            2,
            1,
          ],
        ],
        "size": [
          20,
          16,
        ],
      }
    `);
  });
});
