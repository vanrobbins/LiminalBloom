// The builder's right-click menus (0.7.8 spec §4.2), desktop only, on a draft being edited: the tile's (Edit, Duplicate,
// Move forward / back on a shared rail, Move to face, Remove, each with its key) and an empty cell's (Place the armed
// product here, Add product here). They call the handlers the keys and discs already use. The grid mounts them only
// when `builder.menu` is set, so a published, past, locked or read-only grid keeps the browser's own menu.

"use client";

import { cloneElement, useRef, useState } from "react";

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from "@/components/ui/context-menu";
import { layerGroups, reorderTarget } from "@/lib/planograms/layers";

import type { Cell, GridBuilder, GridMenu } from "./grid-builder";
import type { GridItem } from "./grid-items";

type TileMenuProps = {
  item: GridItem;
  /** Every tile drawn, for whether this one shares a rail. */
  items: readonly GridItem[];
  builder: GridBuilder;
  menu: GridMenu;
  /** Right-clicking a tile selects it first. */
  onSelect: () => void;
  /** The trash disc's removal (it fades the tile first). */
  onRemove: () => void;
  /** The tile button itself: the menu opens on it. */
  children: React.ReactElement;
};

/** Shift+F10 and the Menu key: Radix has no keyboard trigger, so a contextmenu event at the tile's centre does it. */
function openFromKey(e: React.KeyboardEvent) {
  if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
  e.preventDefault();
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }));
}

export function TileMenu({ item, items, builder, menu, onSelect, onRemove, children }: TileMenuProps) {
  const layered = (layerGroups(items).find((g) => g.some((i) => i.id === item.id))?.length ?? 0) > 1;
  const otherFaces = menu.faces.filter((f) => f.faceId !== item.faceId);
  // Edit moves focus into the panel: after the menu has given focus back to the tile, not before.
  const edit = useRef(false);
  return (
    <ContextMenu onOpenChange={(open) => open && onSelect()}>
      <ContextMenuTrigger onKeyDown={openFromKey}>{children}</ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(event) => {
          if (!edit.current) return;
          edit.current = false;
          event.preventDefault();
          builder.onEdit?.(item);
        }}
      >
        <ContextMenuItem
          shortcut="Enter"
          onSelect={() => {
            edit.current = true;
          }}
        >
          Edit
        </ContextMenuItem>
        <ContextMenuItem shortcut="Ctrl+D" onSelect={() => builder.onDuplicate?.(item)}>
          Duplicate
        </ContextMenuItem>
        {layered ? (
          <>
            <ContextMenuItem shortcut="Alt+↑" disabled={reorderTarget(item, items, "forward") === null} onSelect={() => builder.onReorder(item, "forward")}>
              Move forward
            </ContextMenuItem>
            <ContextMenuItem shortcut="Alt+↓" disabled={reorderTarget(item, items, "back") === null} onSelect={() => builder.onReorder(item, "back")}>
              Move back
            </ContextMenuItem>
          </>
        ) : null}
        {otherFaces.length > 0 ? (
          <ContextMenuSub>
            <ContextMenuSubTrigger>Move to face</ContextMenuSubTrigger>
            <ContextMenuSubContent>
              {otherFaces.map((f) => (
                <ContextMenuItem key={f.faceId} onSelect={() => void menu.onMoveToFace(item, f.faceId).then((why) => why && builder.onRefused(why))}>
                  {f.label}
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
        ) : null}
        <ContextMenuSeparator />
        <ContextMenuItem shortcut="Delete" onSelect={onRemove}>
          Remove
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

type CellMenuProps = {
  builder: GridBuilder;
  menu: GridMenu;
  /** The cell under the point the menu was opened at. */
  cellAtPoint: (x: number, y: number) => Cell | null;
  /** The block's surface: the menu opens on it (the tiles above it have their own). */
  children: React.ReactElement;
};

export function CellMenu({ builder, menu, cellAtPoint, children }: CellMenuProps) {
  // Where the pointer was when the menu opened: the contextmenu event comes before the menu does.
  const [cell, setCell] = useState<Cell | null>(null);
  const { armed } = menu;
  // Add product here moves focus (the panel's search): after the menu has given focus back, not before.
  const adding = useRef(false);
  return (
    <ContextMenu>
      <ContextMenuTrigger>
        {cloneElement(children as React.ReactElement<React.ComponentProps<"div">>, {
          onContextMenu: (e: React.MouseEvent) => {
            setCell(cellAtPoint(e.clientX, e.clientY));
          },
        })}
      </ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(event) => {
          if (!adding.current) return;
          adding.current = false;
          event.preventDefault();
          if (cell) menu.onAddAt(cell);
        }}
      >
        {armed ? <ContextMenuItem onSelect={() => cell && armed.place(cell)}>Place {armed.name} here</ContextMenuItem> : null}
        <ContextMenuItem onSelect={() => {
            adding.current = true;
          }}>Add product here</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
