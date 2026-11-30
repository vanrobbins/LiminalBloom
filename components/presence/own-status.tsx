// The signed-in person's own presence status, held once for the whole shell so the account menu's picker, the
// Account page's picker and the live presence that People publishes all read the same value (0.7.2b spec 4.2.5).
// After a save the picker sets it here and the room republishes: shared state, not a reload.

"use client";

import { createContext, useContext, useMemo, useState } from "react";

import type { OwnStatus } from "@/lib/presence/status";

type Value = { own: OwnStatus; setOwn: (next: OwnStatus) => void };

const OwnStatusContext = createContext<Value | null>(null);

export function OwnStatusProvider({ initial, children }: { initial: OwnStatus; children: React.ReactNode }) {
  const [own, setOwn] = useState(initial);
  const value = useMemo(() => ({ own, setOwn }), [own]);
  return <OwnStatusContext value={value}>{children}</OwnStatusContext>;
}

/** Null outside the signed-in shell (tests, the paused and company-only Account page). */
export function useOwnStatus(): Value | null {
  return useContext(OwnStatusContext);
}
