// Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y (Cmd on a Mac) for the builder, outside text fields and dialogs.

"use client";

import { useEffect } from "react";

import { isTyping } from "@/components/ui/is-typing";

export function useUndoKeys(enabled: boolean, travel: (direction: "undo" | "redo") => void) {
  useEffect(() => {
    if (!enabled) return;
    function onKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      // Ctrl+Y is Redo too (the Windows habit; Cmd+Y on a Mac is the browser's History); with Shift it is nothing.
      if (key !== "z" && !(key === "y" && event.ctrlKey && !event.metaKey && !event.shiftKey)) return;
      event.preventDefault();
      travel(key === "y" || event.shiftKey ? "redo" : "undo");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
}
