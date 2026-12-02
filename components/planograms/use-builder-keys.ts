// The builder's desktop keys (0.7.8 spec §4.3), on the window and outside text fields and dialogs: A adds a product
// (the panel's search, else the Add dialog), Ctrl+D (Cmd on a Mac) duplicates the selected tile, [ and ] step through
// the faces, ? opens the shortcuts. A, [, ] and ? take no modifier (Shift only for ?) and ignore key repeat; Ctrl+D
// always stops the browser's bookmark, and ignores repeat too. Ctrl+K and / belong to the palette and are left alone.

"use client";

import { useEffect } from "react";

import { isTyping } from "@/components/ui/is-typing";
import type { PlanogramFace, PlanogramScope } from "@/lib/planograms/types";

import type { GridItem } from "./grid-items";

type Options = {
  enabled: boolean;
  scope: PlanogramScope;
  face: PlanogramFace;
  items: readonly GridItem[];
  selectedId: string | null;
  showFace: (faceId: string) => void;
  duplicate: (item: GridItem) => void;
  onAdd: () => void;
  onHelp: () => void;
};

export function useBuilderKeys({ enabled, scope, face, items, selectedId, showFace, duplicate, onAdd, onHelp }: Options) {
  function onDuplicate() {
    const item = items.find((i) => i.id === selectedId);
    // A Quick Adjust's replacement is not a placement of the draft: nothing to copy.
    if (item && !item.adjusted) duplicate(item);
  }
  // Previous or next face, stopping at the ends; a table set shows its faces as one view.
  function onFace(step: -1 | 1) {
    if (scope.isSet) return;
    const next = scope.faces[scope.faces.findIndex((f) => f.faceId === face.faceId) + step];
    if (next) showFace(next.faceId);
  }
  useEffect(() => {
    if (!enabled) return;
    function onKey(event: KeyboardEvent) {
      if (isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === "d") {
        event.preventDefault();
        if (!event.repeat) onDuplicate();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.key === "?") {
        event.preventDefault();
        return onHelp();
      }
      if (event.shiftKey) return;
      if (key === "a") {
        // Or the "a" would be typed into the search it just focused.
        event.preventDefault();
        onAdd();
      } else if (event.key === "[" || event.key === "]") {
        onFace(event.key === "[" ? -1 : 1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
}
