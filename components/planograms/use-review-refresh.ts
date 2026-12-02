// A peer's review signals cause at most one reload in REFRESH_GAP_MS (the same gap as returning to the page, use-refresh-on-return.ts), once per (round, state) (planogram-screen.tsx).

"use client";

import { useEffect, useRef } from "react";

import { outOfDate, type LatestRound, type ReviewSignal } from "@/lib/planograms/review-signal";

import { REFRESH_GAP_MS } from "./use-refresh-on-return";

/** A peer says a round was sent or closed: reload to the server's word, once per (round, state), and at most once in REFRESH_GAP_MS. */
export function useReviewRefresh(latestRound: LatestRound | null, refresh: () => void) {
  const seen = useRef(new Set<string>());
  const refreshedAt = useRef(0);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(refreshTimer.current), []);
  return function onReview(signal: ReviewSignal) {
    const key = `${signal.id}-${signal.state}`;
    if (seen.current.has(key) || !outOfDate(signal, latestRound)) return;
    seen.current.add(key);
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      refreshedAt.current = Date.now();
      refresh();
    }, Math.max(0, refreshedAt.current + REFRESH_GAP_MS - Date.now()));
  };
}
