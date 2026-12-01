// Who is who in a room (spec realtime-cloudflare 2.2). Identity always comes from the token a
// socket connected with, never from its awareness payload; the payload is only linked by clientID.

export type Identity = { userId: string; name: string; initials: string };
export type PeerEntry = Identity & { clientId: number };
/** What each socket carries in its saved state (survives hibernation). */
export type SocketState = { readonly identity?: Readonly<Identity>; readonly access?: "read" | "write"; readonly exp?: number; readonly clientIds?: readonly number[] };

/** One entry per awareness clientID. A clientID two sockets claim belongs to the one listed first. */
export function buildPeers(sockets: Iterable<SocketState | null | undefined>): PeerEntry[] {
  const out: PeerEntry[] = [];
  const taken = new Set<number>();
  for (const s of sockets) {
    if (!s?.identity) continue;
    for (const clientId of s.clientIds ?? []) {
      if (taken.has(clientId)) continue;
      taken.add(clientId);
      out.push({ clientId, ...s.identity });
    }
  }
  return out;
}
