// The signed-in person's own presence status, held once for the whole shell so the account menu's picker, the
// Account page's picker and the live presence that People publishes all read the same value (0.7.2b spec 4.2.5).
// After a save the picker sets it here and the room republishes: shared state, not a reload. `statusAt` is when it was
// saved, always the server's clock (on load, and the saved time a save returns; never the browser's); it rides with the published presence so, among a person's tabs,
// the newest choice wins. A BroadcastChannel hands a choice to the person's other tabs at once.

"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

import type { OwnStatus } from "@/lib/presence/status";

type Value = { own: OwnStatus; statusAt: number; setOwn: (next: OwnStatus, statusAt: number) => void };

const OwnStatusContext = createContext<Value | null>(null);

export const STATUS_CHANNEL = "lb-status";

type Held = { own: OwnStatus; statusAt: number };

export function OwnStatusProvider({ initial, children }: { initial: OwnStatus; children: React.ReactNode }) {
  const [held, setHeld] = useState<Held>(() => ({ own: initial, statusAt: initial.statusAt ?? 0 }));
  const channel = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const c = new BroadcastChannel(STATUS_CHANNEL);
    channel.current = c;
    c.onmessage = (e: MessageEvent<unknown>) => {
      const m = e.data as Partial<Held> | null;
      if (!m || typeof m.statusAt !== "number" || !m.own || !["online", "away", "dnd"].includes(m.own.status)) return;
      const next: Held = { own: { status: m.own.status, statusText: typeof m.own.statusText === "string" ? m.own.statusText : null }, statusAt: m.statusAt };
      // A choice made at or after the one held is taken.
      setHeld((cur) => (next.statusAt >= cur.statusAt ? next : cur));
    };
    return () => {
      c.close();
      channel.current = null;
    };
  }, []);

  const value = useMemo<Value>(
    () => ({
      own: held.own,
      statusAt: held.statusAt,
      setOwn: (next, savedAt) => {
        const chosen: Held = { own: { status: next.status, statusText: next.statusText }, statusAt: savedAt };
        setHeld(chosen);
        channel.current?.postMessage(chosen);
      },
    }),
    [held],
  );
  return <OwnStatusContext value={value}>{children}</OwnStatusContext>;
}

/** Null outside the signed-in shell (tests, the paused and company-only Account page). */
export function useOwnStatus(): Value | null {
  return useContext(OwnStatusContext);
}
