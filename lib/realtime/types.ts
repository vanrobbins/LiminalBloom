// The shapes the rest of the app sees. Nothing here names the realtime server, so a later move to another
// provider rewrites client.ts and server.ts and leaves every screen and test alone (spec 0.7.2b 2.4).

import type * as Y from "yjs";

/** What a screen shows about the connection: still joining, live, or dropped and retrying. */
export type RealtimeStatus = "connecting" | "live" | "paused";

/** The small part of an awareness object we use; y-protocols' Awareness and the test fake both meet it. */
export interface Awareness {
  getStates(): Map<number, unknown>;
  getLocalState(): unknown;
  setLocalState(state: unknown): void;
  on(event: "change", fn: () => void): void;
  off(event: "change", fn: () => void): void;
}

/**
 * Someone else in the room. userId, name and initials come from the signed token, never from what
 * the peer put in its awareness; `state` is that raw payload, unchecked (validated where it is used).
 */
export type Peer = { clientId: number; userId: string; name: string; initials: string; state: unknown };

export type RealtimeRoom = {
  doc: Y.Doc;
  awareness: Awareness;
  /** False for a read-only connection: the server would drop its writes, so the room refuses them. */
  canWrite(): boolean;
  status(): RealtimeStatus;
  onStatus(fn: () => void): () => void;
  /** Everyone else here, excluding this connection. */
  peers(): Peer[];
  onPeers(fn: () => void): () => void;
  /** Runs `fn` against the doc as one transaction. Returns false, touching nothing, when !canWrite. */
  transact(fn: (doc: Y.Doc) => void): boolean;
  /** Drops the connection and joins again, which fetches a fresh token: access (read or write) is decided at connect. */
  reconnect(): void;
  leave(): void;
};
