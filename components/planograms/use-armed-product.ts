// The product armed from the library (0.7.8 spec §4.1): one at a time. The next click on an empty cell places it
// there; Escape, a click on a tile or on the same row again, or placing it, disarms it.

"use client";

import { useEffect, useState } from "react";

import type { ProductFit } from "@/lib/planograms/types";

export function useArmedProduct(active: boolean) {
  const [armed, setArmed] = useState<ProductFit | null>(null);
  // Nothing is armed while the panel is away.
  const current = active ? armed : null;
  // And it stays let go: showing the panel again (or unlocking the draft) does not bring it back armed.
  if (!active && armed) setArmed(null);
  useEffect(() => {
    if (!current) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setArmed(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current]);
  return { armed: current, arm: setArmed };
}
