// A standing face drawn to scale: a 72 in bay of 3 levels is 24 in a row, so its rows are 2 × ROW_UNITS
// y units tall (block.rowScale 2, one coordinate space). The space is 240 px wide for 12 units (20 px) and 240 px tall for 12 y units (20 px),
// and a tap or drag is measured on the grid's own height, not the width.

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { combinedBlocks, singleBlock } from "@/lib/planograms/set-grid";
import type { PlanogramFace } from "@/lib/planograms/types";

import type { GridItem } from "./grid-items";
import { PlanogramGrid, type GridBuilder } from "./planogram-grid";

const bay: PlanogramFace = { faceId: "w", fixtureId: "w", fixtureName: "Wall", fixtureType: "wall_bay", side: "front", setSide: null, label: "Front", columns: 12, rows: 3, fixtureHeight: 72 };
const tee: GridItem = { id: "p1", faceId: "w", productId: "tee", productName: "Pocket Tee", styleNumber: "PT-1", presentation: "side_hung", pieceCount: 2, col: 0, row: 0, colSpan: 4, rowSpan: 1, imageKey: null, categoryName: "Tops" };
const builder = (): GridBuilder => ({
  canMove: true, check: () => null, onCommit: vi.fn(() => Promise.resolve()), onRefused: vi.fn(), onKey: vi.fn(), onReorder: vi.fn(), onEmpty: vi.fn(), onDragging: vi.fn(), onAdd: vi.fn(),
});
const sized = () =>
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 240, bottom: 240, width: 240, height: 240, toJSON: () => ({}) } as DOMRect);
const root = () => document.querySelector<HTMLElement>("[data-block]")!.parentElement!.parentElement!;

describe("PlanogramGrid with rows to scale", () => {
  afterEach(() => vi.restoreAllMocks());

  it("floors --row by the smallest row scale, and sizes the face in drawn y units", () => {
    render(<PlanogramGrid layout={singleBlock(bay)} items={[]} label="W" onSelect={vi.fn()} />);
    expect(root().style.getPropertyValue("--row")).toBe("max(0.3125rem, var(--cell))");
    expect(document.querySelector<HTMLElement>("[data-block]")!.style.height).toBe("calc(var(--row) * 12)");
  });

  it("puts each bay's level rules at its own row height in a run of wall bays (F-P1)", () => {
    const rack = (faceId: string, rows: number): PlanogramFace => ({ ...bay, faceId, fixtureType: "wall_bay", rows, fixtureHeight: 84 });
    const run = combinedBlocks({ isRun: true, faces: [rack("a", 4), rack("b", 5)] });
    render(<PlanogramGrid layout={run} items={[]} label="R" onSelect={vi.fn()} />);
    const rules = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-block="${id}"] [data-level-rule]`)].map((e) => e.style.top);
    expect(rules("a")).toEqual(["calc(var(--row) * 3.5)", "calc(var(--row) * 7)", "calc(var(--row) * 10.5)"]);
    const units = (id: string) => rules(id).map((top) => Number(/\* ([\d.]+)\)/.exec(top)![1]));
    units("b").forEach((u, i) => expect(u).toBeCloseTo(2.8 * (i + 1)));
    expect(units("b")).toHaveLength(4);
    const heights = [...document.querySelectorAll<HTMLElement>("[data-block]")].map((e) => e.style.height);
    expect(heights.map((h) => Number(/\* ([\d.]+)\)/.exec(h)![1]))).toEqual([expect.closeTo(14), expect.closeTo(14)]);
  });

  it("leaves a top face on square cells", () => {
    render(<PlanogramGrid layout={singleBlock({ ...bay, side: "top", fixtureType: "table" })} items={[]} label="T" onSelect={vi.fn()} />);
    expect(root().style.getPropertyValue("--row")).toBe("var(--cell)");
  });

  it("taps the cell under the pointer, reading y in row units", () => {
    sized();
    const b = builder();
    render(<PlanogramGrid layout={singleBlock(bay)} items={[]} label="W" onSelect={vi.fn()} builder={b} />);
    const block = document.querySelector<HTMLElement>('[data-block="w"]')!;
    // 100 px down is 5 y units of 20 px (240 px over 12): row 1 (4 y units a row).
    fireEvent.pointerDown(block, { pointerType: "mouse", button: 0, clientX: 130, clientY: 100 });
    fireEvent.pointerUp(block, { pointerType: "mouse", clientX: 130, clientY: 100 });
    fireEvent.click(block, { clientX: 130, clientY: 100 });
    expect(b.onAdd).toHaveBeenCalledWith({ faceId: "w", col: 6, row: 1 });
  });

  it("drags a tile down one row for one row's height of pointer", () => {
    sized();
    const b = builder();
    render(<PlanogramGrid layout={singleBlock(bay)} items={[tee]} label="W" selectedId="p1" onSelect={vi.fn()} builder={b} />);
    const tile = screen.getByRole("button", { name: /Pocket Tee/ });
    // A row is 4 y units of 20 px: 80 px.
    fireEvent.pointerDown(tile, { pointerId: 1, button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(tile, { pointerId: 1, clientX: 0, clientY: 80 });
    fireEvent.pointerUp(tile, { pointerId: 1, clientX: 0, clientY: 80 });
    expect(b.onCommit).toHaveBeenCalledWith(tee, expect.objectContaining({ col: 0, row: 1 }), "Moved", expect.any(Function));
  });

  it("draws the tile on rows, and its drag follows the pointer in row units", () => {
    sized();
    render(<PlanogramGrid layout={singleBlock(bay)} items={[tee]} label="W" selectedId="p1" onSelect={vi.fn()} builder={builder()} />);
    const tile = screen.getByRole("button", { name: /Pocket Tee/ });
    expect(tile.style.height).toBe("calc(calc(var(--row) * 4) - 2px)");
    fireEvent.pointerDown(tile, { pointerId: 1, button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(tile, { pointerId: 1, clientX: 0, clientY: 80 });
    expect(tile.style.transform).toContain("var(--row) * 4");
  });
});
