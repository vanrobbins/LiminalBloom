// The products panel's wiring for the screen (0.7.8 spec §4.1): whether it shows (a desktop, an editable grid, not
// hidden by the person), the armed product, and the three ways a pick lands: Enter or a double-click (first open
// spot), a click on an open cell while armed, and nothing else. It goes through the Add dialog's own path
// (use-add-product.ts), so the rules, the status words and the undo step are the same.

"use client";

import { useEffect, useRef, useState } from "react";

import { DESKTOP_QUERY } from "@/components/ui/desktop-query";
import { useMediaQuery } from "@/components/store-map/use-media-query";
import type { PlacementView, ProductFit } from "@/lib/planograms/types";

import type { Cell } from "./grid-builder";
import { LibraryPanel } from "./library-panel";
import { useArmedProduct } from "./use-armed-product";
import { useLibraryShown } from "./use-library-shown";

type Options = {
  /** The grid is editable by this person. */
  canMove: boolean;
  addProduct: (product: ProductFit, cell?: Cell | null) => Promise<string | null>;
  /** Focuses the tile an add placed. */
  focusAdded: (event: Event) => void;
  select: (id: string | null) => void;
  /** The face shown: a cell remembered on another face is forgotten. */
  faceId: string;
  /** The face's placements: a remembered cell is forgotten once something covers it. */
  placements: readonly PlacementView[];
  /** Opens the Add dialog, at a cell or (none) the first open spot. */
  openDialog: (cell: Cell | null) => void;
};

export function useLibrary({ canMove, addProduct, focusAdded, select, faceId, placements, openDialog }: Options) {
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const [shown, setShown] = useLibraryShown();
  const visible = desktop && canMove && shown;
  const { armed, arm } = useArmedProduct(visible);
  const [error, setError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Add product here with the panel showing: the cell the next pick goes to.
  const [remembered, setRemembered] = useState<Cell | null>(null);
  const covered = (c: Cell) => placements.some((p) => p.faceId === c.faceId && c.col >= p.col && c.col < p.col + p.colSpan && c.row >= p.row && c.row < p.row + p.rowSpan);
  const target = visible && !armed && remembered?.faceId === faceId && !covered(remembered) ? remembered : null;
  // Forgotten for good, not just hidden: it does not come back if the cell empties again.
  if (remembered && !target) setRemembered(null);
  useEffect(() => {
    if (!target) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setRemembered(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target]);

  async function place(product: ProductFit, cell?: Cell) {
    arm(null);
    setRemembered(null);
    const refusal = await addProduct(product, cell);
    setError(refusal);
    // The tile it placed is selected; focus follows once it is drawn.
    if (!refusal) requestAnimationFrame(() => focusAdded(new Event("focus")));
  }

  function placeArmed(cell: Cell) {
    if (!armed) return false;
    void place(armed, cell);
    return true;
  }

  const panel = visible ? (
    <LibraryPanel
      searchRef={searchRef}
      armed={armed}
      error={error}
      onArm={(product) => {
        setError(null);
        if (target && product) return void place(product, target);
        // Nothing selected, so the next click on an open cell is an add, not a deselect.
        if (product) select(null);
        arm(product);
      }}
      onPlace={(product) => void place(product, target ?? undefined)}
      onHide={() => setShown(false)}
    />
  ) : null;

  return {
    panel,
    visible,
    armed,
    /** A desktop and an editable grid: the extras (panel, keys, menus) are on, shown or not. */
    extras: desktop && canMove,
    /** Desktop with the panel put away: the corner bar offers Show products. */
    hidden: desktop && canMove && !shown,
    show: () => setShown(true),
    focusSearch: () => searchRef.current?.focus(),
    /** A click on an open cell: places the armed product there and says whether one was. */
    placeArmed,
    /** + and the A key: the panel's search when it shows, else the Add dialog. With a cell (Add product here) the cell is remembered for the next pick. */
    openAdd: (cell: Cell | null = null) => {
      if (!visible) return openDialog(cell);
      if (cell) {
        arm(null);
        setRemembered(cell);
      }
      searchRef.current?.focus();
    },
    /** A tap on an open cell (or Enter on the grid): places the armed product, else opens the Add dialog. */
    onCell: (cell?: Cell) => (cell && placeArmed(cell)) || openDialog(cell ?? null),
    /** The empty-cell menu's armed product, for its Place item. */
    armedMenu: armed ? { name: armed.name, place: (cell: Cell) => void place(armed, cell) } : null,
    /** A click on a tile: the armed product is let go. */
    disarm: () => arm(null),
  };
}
