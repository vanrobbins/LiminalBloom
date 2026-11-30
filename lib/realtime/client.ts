// The browser side of the realtime channel. One of the two files (with server.ts) that may import
// @liveblocks/*; a move to another provider rewrites this file and server.ts only. No React here.

"use client";

import { createClient } from "@liveblocks/client";
import { getYjsProviderForRoom } from "@liveblocks/yjs";

import type { Awareness, Peer, RealtimeRoom, RealtimeStatus } from "./types";

let client: ReturnType<typeof createClient> | null = null;

/** A hidden tab keeps its connection a little past the 5 minutes after which others see it as Away (AWAY_AFTER_MS), so it can show Away before it drops. */
const HIDDEN_KEEP_ALIVE_MS = 360_000;

/** The one Liveblocks client, made on first use. A tab hidden over 6 minutes drops its connection. */
function liveblocks() {
  client ??= createClient({ authEndpoint: "/api/realtime/auth", backgroundKeepAliveTimeout: HIDDEN_KEEP_ALIVE_MS });
  return client;
}

/** Liveblocks' own awareness adds the connection-to-clientID map we need to find who is who. */
type LiveAwareness = Awareness & { actorToClientMap: Map<number, number> };

function toStatus(s: string): RealtimeStatus {
  if (s === "connected") return "live";
  if (s === "reconnecting" || s === "disconnected") return "paused";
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

  return {
    doc,
    awareness,
    canWrite,
    status: () => toStatus(room.getStatus()),
    onStatus(fn) {
      const offStatus = room.subscribe("status", fn);
      const off = () => {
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
