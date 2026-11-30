// The browser side of the realtime channel. One of the two files (with server.ts) that may import
// @liveblocks/*; a move to another provider rewrites this file and server.ts only. No React here.

"use client";

import { createClient } from "@liveblocks/client";
import { getYjsProviderForRoom } from "@liveblocks/yjs";

import { placeBadge } from "./badge";
import type { Awareness, Peer, RealtimeRoom, RealtimeStatus } from "./types";

let client: ReturnType<typeof createClient> | null = null;

/** A hidden tab keeps its connection a little past the 5 minutes after which others see it as Away (AWAY_AFTER_MS), so it can show Away before it drops. */
const HIDDEN_KEEP_ALIVE_MS = 360_000;

/** How long Liveblocks waits before it reports a lost connection; a reconnect that takes less is not shown as "paused" either. */
const LOST_CONNECTION_MS = 5000;

/** The one Liveblocks client, made on first use. A tab hidden over 6 minutes drops its connection. The free-plan badge is top-right, moved above the tab bar on a phone (badge.ts). */
function liveblocks() {
  placeBadge();
  client ??= createClient({ authEndpoint: "/api/realtime/auth", backgroundKeepAliveTimeout: HIDDEN_KEEP_ALIVE_MS, lostConnectionTimeout: LOST_CONNECTION_MS, badgeLocation: "top-right" });
  return client;
}

/** Liveblocks' own awareness adds the connection-to-clientID map we need to find who is who. */
type LiveAwareness = Awareness & { actorToClientMap: Map<number, number> };

/** `reconnecting` is still "connecting" until it has lasted the lost-connection delay (`since` is when it began); `disconnected` is paused at once. */
function toStatus(s: string, reconnectingFor: number): RealtimeStatus {
  if (s === "connected") return "live";
  if (s === "disconnected") return "paused";
  if (s === "reconnecting" && reconnectingFor >= LOST_CONNECTION_MS) return "paused";
  return "connecting";
}

/** Join a room. Call `leave()` when done; it unsubscribes everything first. */
export function joinRoom(roomId: string): RealtimeRoom {
  const { room, leave } = liveblocks().enterRoom(roomId, { initialPresence: {} });
  const provider = getYjsProviderForRoom(room);
  const doc = provider.getYDoc();
  const awareness = provider.awareness as unknown as LiveAwareness;
  const unsubs = new Set<() => void>();

  const canWrite = () => room.getSelf()?.canWrite === true;

  // When the current reconnecting spell began, or null while not reconnecting.
  let reconnectingSince: number | null = null;
  const track = () => {
    if (room.getStatus() !== "reconnecting") reconnectingSince = null;
    else reconnectingSince ??= Date.now();
    return reconnectingSince === null ? 0 : Date.now() - reconnectingSince;
  };

  return {
    doc,
    awareness,
    canWrite,
    status: () => toStatus(room.getStatus(), track()),
    onStatus(fn) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const offStatus = room.subscribe("status", () => {
        clearTimeout(timer);
        const lasted = track();
        // Reconnecting turns into "paused" when the delay is up, with no event of Liveblocks' own to say so.
        if (reconnectingSince !== null && lasted < LOST_CONNECTION_MS) timer = setTimeout(fn, LOST_CONNECTION_MS - lasted);
        fn();
      });
      const off = () => {
        clearTimeout(timer);
        offStatus();
        unsubs.delete(off);
      };
      unsubs.add(off);
      return off;
    },
    peers() {
      const states = awareness.getStates();
      const out: Peer[] = [];
      for (const other of room.getOthers()) {
        // Identity is the token's (id, info); the awareness payload is only linked to it by clientID.
        const clientId = awareness.actorToClientMap.get(other.connectionId);
        if (clientId === undefined || clientId === doc.clientID) continue;
        const info = (other.info ?? {}) as { name?: string; initials?: string };
        out.push({ clientId, userId: other.id ?? "", name: info.name ?? "", initials: info.initials ?? "", state: states.get(clientId) ?? null });
      }
      return out;
    },
    onPeers(fn) {
      const offOthers = room.subscribe("others", fn);
      awareness.on("change", fn);
      const off = () => {
        offOthers();
        awareness.off("change", fn);
        unsubs.delete(off);
      };
      unsubs.add(off);
      return off;
    },
    transact(fn) {
      if (!canWrite()) return false;
      doc.transact(() => fn(doc));
      return true;
    },
    leave() {
      for (const off of [...unsubs]) off();
      leave();
    },
  };
}
