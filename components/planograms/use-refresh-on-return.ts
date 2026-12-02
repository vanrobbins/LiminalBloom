// Refreshes a page when the person comes back to it (tab shown again, window focused) and, while `active`, every POLL_MS.
// Refreshes are at most one per REFRESH_GAP_MS, so a return that fires visibility and focus together reloads once.

"use client";

import { useEffect, useRef } from "react";

/** Two refreshes are at least this far apart. */
export const REFRESH_GAP_MS = 5000;
/** While active, the page refreshes this often. */
export const POLL_MS = 30000;

export function useRefreshOnReturn({ active, refresh }: { active: boolean; refresh: () => void }) {
  const latest = useRef(refresh);
  const refreshedAt = useRef<number | null>(null);
  useEffect(() => {
    latest.current = refresh;
  });
  useEffect(() => {
    const refreshNow = () => {
      const now = Date.now();
      if (refreshedAt.current !== null && now - refreshedAt.current < REFRESH_GAP_MS) return;
      refreshedAt.current = now;
      latest.current();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshNow();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refreshNow);
    // A hidden tab does not poll: coming back refreshes (above).
    const poll = active ? setInterval(() => document.visibilityState === "visible" && refreshNow(), POLL_MS) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refreshNow);
      if (poll !== undefined) clearInterval(poll);
    };
  }, [active]);
}
