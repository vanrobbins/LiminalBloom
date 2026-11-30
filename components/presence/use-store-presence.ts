// Who is here right now, for the People screen (0.7.2b spec 4.2): joins this store's room, publishes this tab's own
// presence, and merges everyone else's into one entry per person. Re-merged when someone joins, leaves or changes,
// and every 30 s so a person whose tabs have all been hidden for 5 minutes turns Away without anything arriving.

"use client";

import { useEffect, useMemo, useState } from "react";

import { useRoom } from "@/lib/realtime/use-room";
import { storeRoom } from "@/lib/realtime/rooms";
import type { Peer, RealtimeStatus } from "@/lib/realtime/types";
import { mergePeople, ownPresence, type PersonPresence } from "@/lib/presence/merge";

import { useOwnStatus } from "./own-status";

const TICK_MS = 30_000;

let beaconAt = 0;
/** A tab that just hid tells the server it was here (last seen, same 5 minute throttle there). Two hooks watch the same tab, so only one beacon goes. */
function sendSeen() {
  if (Date.now() - beaconAt < 1000) return;
  beaconAt = Date.now();
  try {
    navigator.sendBeacon?.("/api/realtime/seen");
  } catch {
    // Last seen is best effort.
  }
}

/** Whether this tab is hidden, and since when; the 5-minute Away rule counts from here. */
export function useHiddenSince(): number | null {
  const [hiddenSince, setHiddenSince] = useState<number | null>(null);
  useEffect(() => {
    const read = () => {
      const hidden = document.visibilityState === "hidden";
      if (hidden) sendSeen();
      setHiddenSince(hidden ? Date.now() : null);
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the browser's current state once on mount
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, []);
  return hiddenSince;
}

/** `page` is where this tab is: People by default, or the planogram editor, which counts as online on People too. */
export function useStorePresence(storeId: string | null, page: "people" | "planogram" = "people"): { people: Map<string, PersonPresence>; now: number; status: RealtimeStatus } {
  const { room, status } = useRoom(storeId ? storeRoom(storeId) : null);
  const shared = useOwnStatus();
  const own = shared?.own;
  const statusAt = shared?.statusAt;
  const ownStatus = own?.status ?? "online";
  const ownText = own?.statusText ?? null;
  const hiddenSince = useHiddenSince();
  const [peers, setPeers] = useState<Peer[]>([]);
  const [now, setNow] = useState(() => Date.now());

  // A connection only shows up for others once it has published, so this runs on join and on every change.
  useEffect(() => {
    room?.awareness.setLocalState(ownPresence({ status: ownStatus, statusText: ownText, statusAt, page, hidden: hiddenSince !== null, hiddenSince: hiddenSince ?? undefined }));
  }, [room, ownStatus, ownText, statusAt, hiddenSince, page]);

  useEffect(() => {
    if (!room) return;
    const refresh = () => {
      setPeers(room.peers());
      setNow(Date.now());
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the room's people are read once on join, then on every change
    refresh();
    const off = room.onPeers(refresh);
    const tick = setInterval(refresh, TICK_MS);
    return () => {
      off();
      clearInterval(tick);
    };
  }, [room]);

  const merged = useMemo(() => mergePeople(peers, now), [peers, now]);
  const people = useMemo(() => new Map((room ? merged : []).map((p) => [p.userId, p])), [room, merged]);
  return { people, now, status };
}
