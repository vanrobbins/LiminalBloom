// One Durable Object per room id (spec realtime-cloudflare 2.2). y-partyserver runs Yjs sync and
// awareness; this class adds who may write, who is who, saving the live draft, and token expiry.

import type { Connection, ConnectionContext } from "partyserver";
import { YServer } from "y-partyserver";
import * as Y from "yjs";

import { forwardedClaims } from "./guard";
import { buildPeers, type SocketState } from "./peers";

/** Close codes the client tells apart: 4001 = token ran out (reconnect for a fresh one), 4003 = refused. */
export const CLOSE_EXPIRED = 4001;
export const CLOSE_REFUSED = 4003;

type Socket = Connection<SocketState>;

export class Room extends YServer<Env> {
  // An idle room keeps its sockets without being billed for time (hibernation).
  static options = { hibernate: true };
  // Save the live draft at most every 2 s while edits flow, and at least every 10 s.
  static callbackOptions = { debounceWait: 2000, debounceMaxWait: 10000 };

  async onLoad() {
    const saved = await this.ctx.storage.get<Uint8Array>("doc");
    if (saved) Y.applyUpdate(this.document, saved);
  }

  async onSave() {
    await this.ctx.storage.put("doc", Y.encodeStateAsUpdate(this.document));
  }

  async onStart() {
    await super.onStart();
    // Record which awareness clientIDs each socket set, so peers can be named from its token.
    // Only joins and leaves change who is who; cursor and drag updates (every 50 ms) send nothing.
    this.document.awareness.on("update", ({ added, removed }: { added: number[]; removed: number[] }, origin: unknown) => {
      if (added.length === 0 && removed.length === 0) return;
      const socket = origin as Socket | null;
      if (socket && typeof socket.setState === "function") {
        socket.setState((prev) => {
          const ids = new Set(prev?.clientIds ?? []);
          for (const id of added) ids.add(id);
          for (const id of removed) ids.delete(id);
          return { ...prev, clientIds: [...ids] };
        });
      }
      this.broadcastPeers();
    });
  }

  /** Only a socket whose token said "write" may change the doc; awareness flows for everyone. */
  isReadOnly(connection: Connection): boolean {
    return (connection as Socket).state?.access !== "write";
  }

  async onConnect(connection: Connection, ctx: ConnectionContext) {
    const socket = connection as Socket;
    const claims = forwardedClaims(ctx.request);
    if (!claims || claims.room !== this.name) {
      socket.close(CLOSE_REFUSED, "refused");
      return;
    }
    socket.setState((prev) => ({ ...prev, identity: { userId: claims.sub, name: claims.name, initials: claims.initials }, access: claims.access, exp: claims.exp }));
    super.onConnect(connection, ctx);
    this.sendCustomMessage(socket, JSON.stringify({ t: "hello", access: claims.access }));
    this.sendCustomMessage(socket, JSON.stringify({ t: "peers", peers: this.peers() }));
    await this.scheduleExpiry(claims.exp * 1000);
  }

  onClose(connection: Connection, code: number, reason: string, wasClean: boolean) {
    super.onClose(connection, code, reason, wasClean);
    this.broadcastPeers(connection);
  }

  /** Clients send no custom messages of their own; anything that arrives is ignored. */
  onCustomMessage() {}

  /** Closes sockets whose token has run out; each reconnects with a fresh token, which re-runs our access check. */
  async onAlarm() {
    const now = Date.now();
    let next = Infinity;
    for (const socket of this.getConnections<SocketState>()) {
      const exp = (socket.state?.exp ?? 0) * 1000;
      if (exp <= now) socket.close(CLOSE_EXPIRED, "token expired");
      else next = Math.min(next, exp);
    }
    if (next !== Infinity) await this.ctx.storage.setAlarm(next);
  }

  private async scheduleExpiry(at: number) {
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > at) await this.ctx.storage.setAlarm(at);
  }

  private peers(leaving?: Connection) {
    const states = [...this.getConnections<SocketState>()].filter((c) => c !== leaving).map((c) => c.state);
    return buildPeers(states);
  }

  private broadcastPeers(leaving?: Connection) {
    this.broadcastCustomMessage(JSON.stringify({ t: "peers", peers: this.peers(leaving) }), leaving);
  }
}
