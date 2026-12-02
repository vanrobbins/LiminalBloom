// The builder's right-click menus on the grid (0.7.8 K8, spec 4.2): the tile's by state, the empty cell's, the key
// that opens it, and no menu at all where the grid has none (read-only, published, past, locked, touch).

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { singleBlock } from "@/lib/planograms/set-grid";
import type { PlanogramFace } from "@/lib/planograms/types";

import type { GridMenu } from "./grid-builder";
import type { GridItem } from "./grid-items";
import { PlanogramGrid, type GridBuilder } from "./planogram-grid";

const face = (faceId: string, label: string): PlanogramFace => ({ faceId, fixtureId: "r", fixtureName: "Rack 1", fixtureType: "rack", side: "front", setSide: null, label, columns: 12, rows: 3 });
const front = face("front", "Front");
const back = face("back", "Back");
const tile = (id: string, name: string, over: Partial<GridItem> = {}): GridItem => ({ id, faceId: "front", productId: id, productName: name, styleNumber: null, presentation: "folded", pieceCount: 2, col: 0, row: 0, colSpan: 4, rowSpan: 2, imageKey: null, categoryName: "Denim", ...over });
const pant = tile("p1", "Pant");
const hung = (id: string, name: string, depth: number) => tile(id, name, { presentation: "face_out", depth });

const sized = () => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 240, bottom: 120, width: 240, height: 120, toJSON: () => ({}) } as DOMRect);

function builderWith(over: Partial<GridBuilder> = {}, menu: Partial<GridMenu> | null = {}): GridBuilder {
  return {
    canMove: true, check: () => null, onCommit: vi.fn(() => Promise.resolve()), onRefused: vi.fn(), onKey: vi.fn(), onReorder: vi.fn(), onEmpty: vi.fn(), onDragging: vi.fn(),
    onAdd: vi.fn(), onDuplicate: vi.fn(), onRemove: vi.fn(() => Promise.resolve(true)), onEdit: vi.fn(),
    ...(menu ? { menu: { faces: [front, back], armed: null, onAddAt: vi.fn(), onMoveToFace: vi.fn(() => Promise.resolve(null)), ...menu } } : {}),
    ...over,
  };
}
function grid(builder: GridBuilder | undefined, items: GridItem[] = [pant]) {
  const onSelect = vi.fn();
  const view = render(<PlanogramGrid layout={singleBlock(front)} items={items} label="Rack 1" selectedId={null} onSelect={onSelect} builder={builder} editing />);
  return { onSelect, ...view };
}
const tileEl = (name: RegExp) => screen.getByRole("button", { name });
const menuItems = () => screen.queryAllByRole("menuitem").map((i) => i.textContent);

describe("tile menu", () => {
  afterEach(() => vi.restoreAllMocks());

  it("opens on a right click, selects the tile, and lists Edit, Duplicate, Move to face and Remove with their keys", () => {
    const { onSelect } = grid(builderWith());
    fireEvent.contextMenu(tileEl(/^Pant/));
    expect(onSelect).toHaveBeenCalledWith("p1");
    expect(menuItems()).toEqual(["EditEnter", "DuplicateCtrl+D", "Move to face", "RemoveDelete"]);
  });

  it("the layer items show only on a shared rail, and one with nothing to pass is disabled", () => {
    grid(builderWith(), [hung("a", "Alpha", 0), hung("b", "Beta", 1)]);
    fireEvent.contextMenu(tileEl(/^Alpha/));
    expect(menuItems()).toContain("Move forwardAlt+↑");
    expect(screen.getByRole("menuitem", { name: /Move forward/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: /Move back/ })).not.toHaveAttribute("aria-disabled");
  });

  it("Move to face is left out with a single face", () => {
    grid(builderWith({}, { faces: [front] }));
    fireEvent.contextMenu(tileEl(/^Pant/));
    expect(menuItems().join()).not.toContain("Move to face");
  });

  it("Duplicate and Move back call the handlers the keys already use", () => {
    const builder = builderWith();
    const first = grid(builder);
    fireEvent.contextMenu(tileEl(/^Pant/));
    fireEvent.click(screen.getByRole("menuitem", { name: /Duplicate/ }));
    expect(builder.onDuplicate).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }));
    first.unmount();
    const layered = builderWith();
    grid(layered, [hung("a", "Alpha", 0), hung("b", "Beta", 1)]);
    fireEvent.contextMenu(tileEl(/^Beta/));
    fireEvent.click(screen.getByRole("menuitem", { name: /Move forward/ }));
    expect(layered.onReorder).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }), "forward");
  });

  it("Remove removes the tile, and Edit opens its panel once the menu has closed", async () => {
    const builder = builderWith();
    grid(builder);
    fireEvent.contextMenu(tileEl(/^Pant/));
    fireEvent.click(screen.getByRole("menuitem", { name: /Edit/ }));
    await waitFor(() => expect(builder.onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" })));
    fireEvent.contextMenu(tileEl(/^Pant/));
    fireEvent.click(screen.getByRole("menuitem", { name: /Remove/ }));
    await waitFor(() => expect(builder.onRemove).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" })));
  });

  it("Move to face moves it, and a refusal goes to the status line", async () => {
    const onMoveToFace = vi.fn(() => Promise.resolve("Nothing fits on the Back."));
    const builder = builderWith({}, { onMoveToFace });
    grid(builder);
    fireEvent.contextMenu(tileEl(/^Pant/));
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Move to face" }), { key: "ArrowRight" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Back" }));
    expect(onMoveToFace).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }), "back");
    await waitFor(() => expect(builder.onRefused).toHaveBeenCalledWith("Nothing fits on the Back."));
  });

  it("Shift+F10 and the Menu key open it from the keyboard", () => {
    const first = grid(builderWith());
    fireEvent.keyDown(tileEl(/^Pant/), { key: "F10", shiftKey: true });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    first.unmount();
    grid(builderWith());
    fireEvent.keyDown(tileEl(/^Pant/), { key: "ContextMenu" });
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("no menu where the grid has no menu config (published, past, locked, touch, phone) or no builder (read-only)", () => {
    for (const builder of [builderWith({}, null), undefined]) {
      const { unmount } = grid(builder);
      fireEvent.contextMenu(tileEl(/^Pant/));
      expect(screen.queryByRole("menu")).toBeNull();
      unmount();
    }
  });
});

describe("empty-cell menu", () => {
  afterEach(() => vi.restoreAllMocks());
  const block = () => document.querySelector<HTMLElement>("[data-block]")!;

  it("offers Add product here for the cell under the pointer", async () => {
    sized();
    const builder = builderWith();
    grid(builder, []);
    // 20 px a unit, a row is 40 px: (50, 50) is column 2, row 1.
    fireEvent.contextMenu(block(), { clientX: 50, clientY: 50 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Add product here" }));
    await waitFor(() => expect(builder.menu?.onAddAt).toHaveBeenCalledWith({ faceId: "front", col: 2, row: 1 }));
    expect(builder.onAdd).not.toHaveBeenCalled();
  });

  it("with a product armed it leads with Place it here, which places it at that cell", () => {
    sized();
    const place = vi.fn();
    grid(builderWith({}, { armed: { name: "Linen shirt", place } }), []);
    fireEvent.contextMenu(block(), { clientX: 90, clientY: 10 });
    expect(menuItems()).toEqual(["Place Linen shirt here", "Add product here"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Place Linen shirt here" }));
    expect(place).toHaveBeenCalledWith({ faceId: "front", col: 4, row: 0 });
  });

  it("is not there without the menu config", () => {
    sized();
    grid(builderWith({}, null), []);
    fireEvent.contextMenu(block(), { clientX: 50, clientY: 50 });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a right click on a tile opens the tile's menu only, not the cell's under it", () => {
    sized();
    grid(builderWith());
    fireEvent.contextMenu(tileEl(/^Pant/));
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    expect(menuItems()).not.toContain("Add product here");
  });
});
