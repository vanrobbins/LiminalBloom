// Others see where the tile would land while it is dragged (planogram-grid.tsx); cleared when it drops or the press is cancelled.

"use client";

import { useEffect } from "react";

import type { PlacementFields } from "@/lib/planograms/types";

import type { PlanogramGridProps } from "./planogram-grid-props";

export function useLandingReport(onLanding: PlanogramGridProps["onLanding"], placementId: string | undefined, target: PlacementFields | null) {
  const [faceId, col, row, colSpan, rowSpan] = placementId !== undefined && target ? [target.faceId, target.col, target.row, target.colSpan, target.rowSpan] : [];
  useEffect(() => {
    if (placementId === undefined || faceId === undefined) return;
    onLanding?.({ placementId, faceId, col: col!, row: row!, colSpan: colSpan!, rowSpan: rowSpan! });
    return () => onLanding?.(null);
  }, [onLanding, placementId, faceId, col, row, colSpan, rowSpan]);
}
