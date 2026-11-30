// What other people have selected or are dragging on a planogram (0.7.2b spec 4.3), read from the room's awareness.
// Pure: the payloads are the peers' own unchecked word, so each goes through parsePresence.

import type { Peer } from "@/lib/realtime/types";

import { parsePresence, type PresenceDrag } from "./merge";

export const PEER_COLOURS = 6;

export type PeerMark = {
  /** One per tab: a person with two tabs open can mark two tiles. */
  key: number;
  userId: string;
  name: string;
  initials: string;
  selection?: string;
  drag?: PresenceDrag;
};

/** A stable colour slot, 1 to PEER_COLOURS, from the person's id (the `--peer-N` tokens). */
export function peerColour(userId: string): number {
  let h = 0;
  for (const ch of userId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h % PEER_COLOURS) + 1;
}

/** Peers with something selected or dragged, leaving out the signed-in person's own tabs. */
export function peerMarks(peers: Peer[], selfId?: string): PeerMark[] {
  const marks: PeerMark[] = [];
  for (const peer of peers) {
    if (peer.userId === selfId) continue;
    const { selection, drag } = parsePresence(peer.state);
    if (selection === undefined && drag === undefined) continue;
    marks.push({ key: peer.clientId, userId: peer.userId, name: peer.name, initials: peer.initials, selection, drag });
  }
  return marks;
}
