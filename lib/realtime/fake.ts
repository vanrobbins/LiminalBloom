// An in-memory room for tests elsewhere: no network, no Worker. Docs stay in sync through Yjs
// update events, awareness is a plain value per peer, and identity comes from the person passed to
// join, as the real room's comes from the token.

import * as Y from "yjs";

import type { Awareness, Peer, RealtimeRoom, RealtimeStatus } from "./types";

type Person = { userId: string; name: string; initials: string };

type Member = {
  person: Person;
  canWrite: boolean;
  doc: Y.Doc;
  local: unknown;
  awarenessFns: Set<() => void>;
  statusFns: Set<() => void>;
  peerFns: Set<() => void>;
};

/** Origin on updates applied from another peer, so they are not sent back out. */
const SYNC = Symbol("fake-hub-sync");

export function createFakeHub() {
  let status: RealtimeStatus = "live";
  const members = new Set<Member>();

  const notifyPeers = () =>
    members.forEach((m) => {
      m.awarenessFns.forEach((f) => f());
      m.peerFns.forEach((f) => f());
    });

  /** `onReconnect` stands in for the token route being asked again: it says whether the new connection may write. */
  function join(person: Person, { canWrite, onReconnect }: { canWrite: boolean; onReconnect?: () => boolean }): RealtimeRoom {
    const doc = new Y.Doc();
    const me: Member = { person, canWrite, doc, local: null, awarenessFns: new Set(), statusFns: new Set(), peerFns: new Set() };
    // Catch up with whoever is already here, then relay this doc's own changes to the others.
    for (const m of members) Y.applyUpdate(doc, Y.encodeStateAsUpdate(m.doc), SYNC);
    doc.on("update", (update: Uint8Array, origin: unknown) => {
      // A read-only connection's writes are dropped by the real server, so they never reach others.
      if (origin === SYNC || !me.canWrite) return;
      for (const m of members) if (m !== me) Y.applyUpdate(m.doc, update, SYNC);
    });
    members.add(me);

    const awareness: Awareness = {
      getStates: () => new Map([...members].filter((m) => m.local !== null).map((m) => [m.doc.clientID, m.local] as [number, unknown])),
      getLocalState: () => me.local,
      setLocalState(state) {
        me.local = state;
        notifyPeers();
      },
      on: (_event, fn) => void me.awarenessFns.add(fn),
      off: (_event, fn) => void me.awarenessFns.delete(fn),
    };

    notifyPeers();
    return {
      doc,
      awareness,
      canWrite: () => me.canWrite,
      status: () => status,
      onStatus(fn) {
        me.statusFns.add(fn);
        return () => void me.statusFns.delete(fn);
      },
      peers: () => [...members].filter((m) => m !== me).map((m): Peer => ({ clientId: m.doc.clientID, ...m.person, state: m.local })),
      onPeers(fn) {
        me.peerFns.add(fn);
        return () => void me.peerFns.delete(fn);
      },
      transact(fn) {
        if (!me.canWrite) return false;
        doc.transact(() => fn(doc));
        return true;
      },
      reconnect() {
        if (onReconnect) me.canWrite = onReconnect();
      },
      leave() {
        members.delete(me);
        me.awarenessFns.clear();
        me.statusFns.clear();
        me.peerFns.clear();
        notifyPeers();
      },
    };
  }

  return {
    join,
    /** Set the status every room in this hub reports, and tell them. */
    setStatus(next: RealtimeStatus) {
      status = next;
      members.forEach((m) => m.statusFns.forEach((f) => f()));
    },
  };
}
