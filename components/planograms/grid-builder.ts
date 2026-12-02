// What a planogram grid lets its selected tile do (planogram-grid.tsx): move and resize it, nudge it by
// key, remove it and open its panel. Built by use-placement-actions.ts.

import type { PlacementFields, PlanogramFace } from "@/lib/planograms/types";

import type { GridItem } from "./grid-items";

/** The empty cell a tap pointed at. */
export type Cell = { faceId: string; col: number; row: number };

export type GridBuilder = {
  /** The selected tile may be dragged, resized and moved with the arrow keys. */
  canMove: boolean;
  /** Why a tile can't go there (rules.ts words), or null. */
  check: (item: GridItem, fields: PlacementFields) => string | null;
  /** Saves a drop; the tile stays where it landed until this settles. `onFound` names the tile it was saved to (a started draft renames it). */
  onCommit: (item: GridItem, fields: PlacementFields, verb: "Moved" | "Resized", onFound: (id: string) => void) => Promise<unknown>;
  /** An invalid drop: it has already snapped back; say why. */
  onRefused: (message: string) => void;
  /** An arrow key on the selected tile: where it goes, or null (it can't; the builder has said why). Held and saved like a drop. */
  onKey: (item: GridItem, key: string, shift: boolean) => { fields: PlacementFields; verb: "Moved" | "Resized" } | null;
  /** Alt+Up / Alt+Down on the selected tile: Move forward / Move back on a shared rail. */
  onReorder: (item: GridItem, direction: "forward" | "back") => void;
  /** Tap on empty space while a tile is selected, or Escape on the selected tile. */
  onEmpty: () => void;
  /** A still tap on empty space with nothing selected (the cell tapped), or Enter on the focused grid (no cell): opens Add product. */
  onAdd?: (cell?: Cell) => void;
  /** Ctrl+D, or the tile menu's Duplicate (desktop only): absent elsewhere. */
  onDuplicate?: (item: GridItem) => void;
  onDragging: (isDragging: boolean) => void;
  /** Trash on the selected tile: resolves true once it's gone, false if refused (the tile comes back). With onEdit, shows the corner discs. */
  onRemove?: (item: GridItem) => Promise<boolean>;
  /** Pencil, or another tap on the selected tile: opens its panel. */
  onEdit?: (item: GridItem) => void;
  /** Right-click menus (desktop, a draft being edited; absent everywhere else, where the browser's menu shows). */
  menu?: GridMenu;
};

/** What the tile and empty-cell menus need beyond the builder's own handlers (grid-menus.tsx). */
export type GridMenu = {
  faces: readonly PlanogramFace[];
  /** Move to face: resolves to why it couldn't, or null. */
  onMoveToFace: (item: GridItem, faceId: string) => Promise<string | null>;
  /** The product armed in the products panel, and where it goes. */
  armed: { name: string; place: (cell: Cell) => void } | null;
  /** Add product here: the panel search when it shows, else the Add dialog at this cell. Never places the armed product. */
  onAddAt: (cell: Cell) => void;
};
