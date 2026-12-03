// The map editor's phone sheets (spec §10): the selection's properties as a
// peek panel over the map, and everything on the map as a list.

"use client";

import type { Dispatch } from "react";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { entranceLabel } from "@/lib/layout/format";
import { shownName } from "@/lib/layout/run-names";
import type { SessionAction } from "@/lib/layout/session";
import { OUTLINE_ID, type Issue, type Layout } from "@/lib/layout/types";

import { LayoutList } from "./layout-list";

// The peek sheet's title row carries the name of what is selected (X beside it), so the
// properties body does not repeat it on a phone.
function selectionTitle(layout: Layout, selection: readonly string[]): string {
  if (selection.length > 1) return `${selection.length} items selected`;
  const [id] = selection;
  if (id === OUTLINE_ID) return "Store outline";
  const zone = layout.zones.find((z) => z.id === id);
  if (zone) return zone.name;
  const fixture = layout.fixtures.find((f) => f.id === id);
  if (fixture) return shownName(layout.frameRuns, fixture);
  if (id && layout.entrances.some((e) => e.id === id)) return entranceLabel(layout, id);
  return "Selected";
}

type EditorSheetsProps = {
  layout: Layout;
  selection: readonly string[];
  issues: Issue[];
  storeId: string;
  dispatch: Dispatch<SessionAction>;
  listOpen: boolean;
  onListOpenChange: (open: boolean) => void;
  properties: React.ReactNode;
};

export function EditorSheets({ layout, selection, issues, storeId, dispatch, listOpen, onListOpenChange, properties }: EditorSheetsProps) {
  return (
    <>
      <BottomSheet
        peek
        open={selection.length > 0 && !listOpen}
        onOpenChange={(open) => {
          if (!open) dispatch({ type: "select", ids: [] });
        }}
        title={selectionTitle(layout, selection)}
      >
        {properties}
      </BottomSheet>
      <BottomSheet open={listOpen} onOpenChange={onListOpenChange} title="Everything on the map">
        {/* Choosing an item closes the sheet, so its properties can show. */}
        <LayoutList
          layout={layout}
          selection={selection}
          issues={issues}
          storeKey={storeId}
          dispatch={(action) => {
            dispatch(action);
            if (action.type === "reveal") onListOpenChange(false);
          }}
        />
      </BottomSheet>
    </>
  );
}
