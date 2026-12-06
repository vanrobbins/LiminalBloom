// One Durable Object per room id (spec realtime-cloudflare 2.2). y-partyserver runs Yjs sync and
// awareness; this class adds who may write, who is who, saving the live draft, and token expiry.

import type { Connection, ConnectionContext, WSMessage } from "partyserver";
import { YServer } from "y-partyserver";
import * as Y from "yjs";

import { forwardedClaims } from "./guard";
import { buildPeers, type SocketState } from "./peers";

/** Close codes the client tells apart: 4001 = token ran out (reconnect for a fresh one), 4003 = refused. */
export const CLOSE_EXPIRED = 4001;
export const CLOSE_REFUSED = 4003;

/** 1009 = message too big, 4008 = sending too fast (policy). */
export const CLOSE_TOO_BIG = 1009;
export const CLOSE_TOO_FAST = 4008;

/** Caps (security review C3). A planogram draft update is a few KB; these leave a wide margin. */
export const MAX_MESSAGE_BYTES = 256 * 1024;
export const MAX_AWARENESS_BYTES = 8 * 1024;
export const MAX_DOC_BYTES = 1024 * 1024;
/** Cursor and drag updates run near 20/s, so 30/s sustained with a burst of 60 never touches a real client. */
export const MESSAGES_PER_SECOND = 30;
export const MESSAGE_BURST = 60;
/** Dropped messages in a row before the socket is closed. */
export const MAX_STRIKES = 30;

const MESSAGE_AWARENESS = 1;

type Socket = Connection<SocketState>;

/** Reads a lib0 varuint at `pos`; returns [value, nextPos]. Throws on a truncated or oversized number. */
function readVarUint(bytes: Uint8Array, pos: number): [number, number] {
  let n = 0;
  let mul = 1;
  for (let i = 0; i < 8; i++) {
    const b = bytes[pos + i];
    if (b === undefined) throw new Error("truncated");
    n += (b & 0x7f) * mul;
    if (b < 0x80) return [n, pos + i + 1];
    mul *= 128;
  }
  throw new Error("varuint too long");
}

/** Reads a varuint-prefixed run of bytes at `pos`; returns the end position. */
function skipVarBytes(bytes: Uint8Array, pos: number): number {
  const [len, next] = readVarUint(bytes, pos);
  if (next + len > bytes.byteLength) throw new Error("truncated");
  return next + len;
}

/** The clientIDs an awareness message (type byte, then a varuint8array of entries) sets or removes; throws if malformed. */
export function awarenessClientIds(bytes: Uint8Array): number[] {
  let [, pos] = readVarUint(bytes, 0);
  const [len, start] = readVarUint(bytes, pos);
  if (start + len > bytes.byteLength) throw new Error("truncated");
  pos = start;
  let count: number;
  [count, pos] = readVarUint(bytes, pos);
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    let id: number;
    [id, pos] = readVarUint(bytes, pos);
    ids.push(id);
    [, pos] = readVarUint(bytes, pos); // clock
    pos = skipVarBytes(bytes, pos); // state JSON
    if (pos > start + len) throw new Error("overrun");
  }
  return ids;
}

export class Room extends YServer<Env> {
  // An idle room keeps its sockets without being billed for time (hibernation).
  static options = { hibernate: true };
  // Save the live draft at most every 2 s while edits flow, and at least every 10 s.
  static callbackOptions = { debounceWait: 2000, debounceMaxWait: 10000 };

  async onLoad() {
    // A tombstone written by a purge: a room deleted once stays refused, even after the Durable Object is evicted and wakes again.
    if (await this.ctx.storage.get("purged")) this.purged = true;
    const saved = this.purged ? undefined : await this.ctx.storage.get<Uint8Array>("doc");
    if (saved) Y.applyUpdate(this.document, saved);
  }

  private oversizeLogged = false;
  private rate = new Map<string, { tokens: number; at: number; strikes: number }>();

  /** Set by a purge: the room is being deleted, so nothing may write its storage again. */
  private purged = false;

  async onSave() {
    if (this.purged) return;
    const update = Y.encodeStateAsUpdate(this.document);
    if (update.byteLength > MAX_DOC_BYTES) {
      // Keep serving the live room, but never write a draft this big; the last good save stays.
      if (!this.oversizeLogged) {
        this.oversizeLogged = true;
        console.warn(`room ${this.name}: document is ${update.byteLength} bytes, over ${MAX_DOC_BYTES}; not saving`);
      }
      return;
    }
    this.oversizeLogged = false;
    await this.ctx.storage.put("doc", update);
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

  /**
   * The one plain request a room answers (0.8.10): a signed purge, forwarded by the Worker with its claims. Closes every socket,
   * empties the live doc and deletes the room's storage, so a deleted store's drafts are gone. Anything else is a bare 404/403.
   */
  async onRequest(request: Request): Promise<Response> {
    const claims = forwardedClaims(request);
    if (request.method !== "POST" || !claims || claims.access !== "purge" || claims.room !== this.name) return new Response(null, { status: 403 });
    this.purged = true;
    for (const socket of this.getConnections()) socket.close(CLOSE_REFUSED, "room deleted");
    // The planogram drafts are one Y.Map per room (lib/planograms/live-doc.ts). A type that arrived only as an update is still generic
    // here, and getMap turns it into the map it is; anything that is not a map is left, since the storage below is deleted anyway.
    this.document.transact(() => {
      for (const name of [...this.document.share.keys()]) {
        try {
          this.document.getMap(name).clear();
        } catch {
          // Not a map: nothing to clear.
        }
      }
    });
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.put("purged", true);
    return new Response(null, { status: 204 });
  }

  /** Only a socket whose token said "write" may change the doc; awareness flows for everyone. */
  isReadOnly(connection: Connection): boolean {
    return (connection as Socket).state?.access !== "write";
  }

  async onConnect(connection: Connection, ctx: ConnectionContext) {
    const socket = connection as Socket;
    const claims = forwardedClaims(ctx.request);
    if (this.purged || !claims || claims.room !== this.name || claims.access === "purge") {
      socket.close(CLOSE_REFUSED, "refused");
      return;
    }
    const { access } = claims;
    socket.setState((prev) => ({ ...prev, identity: { userId: claims.sub, name: claims.name, initials: claims.initials }, access, exp: claims.exp }));
    super.onConnect(connection, ctx);
    this.sendCustomMessage(socket, JSON.stringify({ t: "hello", access }));
    this.sendCustomMessage(socket, JSON.stringify({ t: "peers", peers: this.peers() }));
    await this.scheduleExpiry(claims.exp * 1000);
  }

  /** Size, rate and awareness-ownership guards in front of y-partyserver's handler; refused messages are never relayed. */
  onMessage(connection: Connection, message: WSMessage) {
    if (typeof message !== "string") {
      const bytes = message instanceof Uint8Array ? message : message instanceof ArrayBuffer ? new Uint8Array(message) : new Uint8Array(message.buffer, message.byteOffset, message.byteLength);
      if (bytes.byteLength > MAX_MESSAGE_BYTES) return connection.close(CLOSE_TOO_BIG, "too big");
      if (!this.withinRate(connection)) return;
      if (bytes[0] === MESSAGE_AWARENESS && (bytes.byteLength > MAX_AWARENESS_BYTES || !this.ownsAll(connection as Socket, bytes))) return;
      return super.onMessage(connection, message);
    }
    if (!this.withinRate(connection)) return;
    return super.onMessage(connection, message);
  }

  /** Token bucket per socket; dropped messages count as strikes, and a run of them closes the socket. */
  private withinRate(connection: Connection): boolean {
    const now = Date.now();
    const b = this.rate.get(connection.id) ?? { tokens: MESSAGE_BURST, at: now, strikes: 0 };
    b.tokens = Math.min(MESSAGE_BURST, b.tokens + ((now - b.at) / 1000) * MESSAGES_PER_SECOND);
    b.at = now;
    this.rate.set(connection.id, b);
    if (b.tokens >= 1) {
      b.tokens -= 1;
      b.strikes = 0;
      return true;
    }
    if (++b.strikes >= MAX_STRIKES) connection.close(CLOSE_TOO_FAST, "too fast");
    return false;
  }

  /** Every clientID in an awareness update is the socket's own. A socket with none yet may claim one id no other socket holds; it never gets a second. */
  private ownsAll(socket: Socket, bytes: Uint8Array): boolean {
    let ids: number[];
    try {
      ids = awarenessClientIds(bytes);
    } catch {
      return false;
    }
    let mine = socket.state?.clientIds ?? [];
    for (const id of ids) {
      if (mine.includes(id)) continue;
      if (mine.length > 0 || this.heldByOther(id, socket)) return false;
      mine = [id];
    }
    return true;
  }

  private heldByOther(id: number, socket: Socket): boolean {
    for (const other of this.getConnections<SocketState>()) {
      if (other.id !== socket.id && other.state?.clientIds?.includes(id)) return true;
    }
    return false;
  }

  onClose(connection: Connection, code: number, reason: string, wasClean: boolean) {
    this.rate.delete(connection.id);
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
