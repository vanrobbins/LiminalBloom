// Joins a realtime room for as long as a component is mounted. The room is made in an effect, never
// during render, because joining opens a connection; null means "no room on this screen".

"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { joinRoom } from "./client";
import type { RealtimeRoom, RealtimeStatus } from "./types";

const NEVER = () => () => {};

export function useRoom(roomId: string | null): { room: RealtimeRoom | null; status: RealtimeStatus } {
  const [joined, setJoined] = useState<{ id: string; room: RealtimeRoom } | null>(null);

  useEffect(() => {
    if (roomId === null) return;
    const room = joinRoom(roomId);
    // Joining opens a connection, so it happens here; the room it returns is what we hand to the screen.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setJoined({ id: roomId, room });
    return () => {
      room.leave();
      setJoined(null);
    };
  }, [roomId]);

  const room = joined && joined.id === roomId ? joined.room : null;
  // Stable per room: a new function each render would make useSyncExternalStore unsubscribe and resubscribe every time.
  const subscribe = useCallback((fn: () => void) => (room ? room.onStatus(fn) : NEVER()), [room]);
  const status = useSyncExternalStore(
    subscribe,
    () => (room ? room.status() : "connecting"),
    () => "connecting" as const,
  );
  return { room, status };
}
