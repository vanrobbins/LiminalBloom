// The browser side of the realtime channel: our Cloudflare Worker through y-partyserver's YProvider
// (spec realtime-cloudflare 2.4). One of the two files (with server.ts) that know which realtime
// server we use; a move to another one rewrites this file and server.ts only. No React here.

"use client";

import * as Y from "yjs";
import YProvider from "y-partyserver/provider";

import type { Awareness, Peer, RealtimeRoom, RealtimeStatus } from "./types";

/** A hidden tab keeps its connection a little past the 5 minutes after which others see it as Away (AWAY_AFTER_MS), so it can show Away before it drops. */
export const HIDDEN_KEEP_ALIVE_MS = 360_000;

/** A lost connection that comes back within this long is not shown as "paused". */
export const LOST_CONNECTION_MS = 5000;

/** The Worker's address, without a scheme (YProvider uses ws:// for localhost, wss:// otherwise). Must be written out in full so Next inlines it. */
const HOST = process.env.NEXT_PUBLIC_REALTIME_HOST ?? "";

/** What the room sends us, besides the doc and awareness (workers/realtime/src/room.ts). */
type ServerMessage = { t: "hello"; access: "read" | "write" } | { t: "peers"; peers: { clientId: number; userId: string; name: string; initials: string }[] };

function parseMessage(text: string): ServerMessage | null {
  try {
    return JSON.parse(text) as ServerMessage;
  } catch {
    return null;
  }
}

/** Join a room. Call `leave()` when done; it unsubscribes everything first. */
export function joinRoom(roomId: string): RealtimeRoom {
  const doc = new Y.Doc();
  // Set once the token route refuses us: no more token fetches or reconnects for this room.
  let refused = false;
  // A fresh token on every connect, so one that has run out (the Worker closes it, 4001) never comes back.
  const params = async () => {
    const res = await fetch("/api/realtime/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ room: roomId }) }).catch(() => null);
    if (res?.status === 403) {
      refused = true;
      // After this connect attempt has started, so it is closed rather than left retrying.
      setTimeout(() => provider.disconnect());
      return {};
    }
    // Any other failure connects without a token: the Worker refuses it and the provider retries with backoff.
    const body = res?.ok ? ((await res.json().catch(() => null)) as { token?: string } | null) : null;
    return { token: body?.token };
  };
  // Cross-tab BroadcastChannel off: every change goes through the Worker, which referees read-only.
  const provider = new YProvider(HOST, roomId, doc, { party: "room", params, disableBc: true });
  const awareness = provider.awareness as Awareness;

  let writable = false;
  let hello = false;
  let serverPeers: Extract<ServerMessage, { t: "peers" }>["peers"] = [];
  let hiddenDrop = false;
  // When the connection was last lost, or null while live (or before it ever was).
  let lostSince: number | null = null;

  const statusFns = new Set<() => void>();
  const peerFns = new Set<() => void>();
  const emit = (fns: Set<() => void>) => {
    for (const fn of [...fns]) fn();
  };

  const live = () => provider.wsconnected && hello;

  let pausedTimer: ReturnType<typeof setTimeout> | undefined;
  const onProviderStatus = ({ status }: { status: string }) => {
    if (status === "disconnected") {
      writable = false;
      hello = false;
      serverPeers = [];
      lostSince = Date.now();
      clearTimeout(pausedTimer);
      // A lost connection turns into "paused" when the delay is up, with no provider event to say so.
      pausedTimer = setTimeout(() => emit(statusFns), LOST_CONNECTION_MS);
      emit(peerFns);
    }
    emit(statusFns);
  };
  provider.on("status", onProviderStatus);

  const onMessage = (text: string) => {
    const message = parseMessage(text);
    if (message?.t === "hello") {
      writable = message.access === "write";
      hello = true;
      lostSince = null;
      clearTimeout(pausedTimer);
      emit(statusFns);
    } else if (message?.t === "peers" && Array.isArray(message.peers)) {
      serverPeers = message.peers;
      emit(peerFns);
    }
  };
  provider.on("custom-message", onMessage);

  const onAwareness = () => emit(peerFns);
  awareness.on("change", onAwareness);

  // A tab hidden longer than the keep-alive drops its connection and rejoins, with a new token, when shown.
  let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
  const onVisibility = () => {
    clearTimeout(hiddenTimer);
    if (document.visibilityState === "hidden") {
      hiddenTimer = setTimeout(() => {
        hiddenDrop = true;
        provider.disconnect();
        emit(statusFns);
      }, HIDDEN_KEEP_ALIVE_MS);
    } else if (hiddenDrop && !refused) {
      hiddenDrop = false;
      void provider.connect().catch(() => {});
      emit(statusFns);
    }
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);

  const status = (): RealtimeStatus => {
    if (live()) return "live";
    if (refused || hiddenDrop) return "paused";
    if (lostSince !== null && Date.now() - lostSince >= LOST_CONNECTION_MS) return "paused";
    return "connecting";
  };

  const canWrite = () => live() && writable;

  return {
    doc,
    awareness,
    canWrite,
    status,
    onStatus(fn) {
      statusFns.add(fn);
      return () => statusFns.delete(fn);
    },
    peers() {
      const states = awareness.getStates();
      // Identity is the token's, as the Worker sends it; the awareness payload is only linked to it by clientID.
      return serverPeers.filter((p) => p.clientId !== doc.clientID).map((p): Peer => ({ clientId: p.clientId, userId: p.userId, name: p.name, initials: p.initials, state: states.get(p.clientId) ?? null }));
    },
    onPeers(fn) {
      peerFns.add(fn);
      return () => peerFns.delete(fn);
    },
    transact(fn) {
      if (!canWrite()) return false;
      doc.transact(() => fn(doc));
      return true;
    },
    reconnect() {
      if (refused) return;
      hiddenDrop = false;
      provider.disconnect();
      // The provider's own close handling reconnects once connect() has asked for it, and fetches a new token (params above).
      void provider.connect().catch(() => {});
      emit(statusFns);
    },
    leave() {
      statusFns.clear();
      peerFns.clear();
      clearTimeout(pausedTimer);
      clearTimeout(hiddenTimer);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
      awareness.off("change", onAwareness);
      provider.off("status", onProviderStatus);
      provider.off("custom-message", onMessage);
      provider.destroy();
      // Also ends the awareness (its own timer goes with the doc).
      doc.destroy();
    },
  };
}
