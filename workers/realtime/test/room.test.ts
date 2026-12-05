import * as awarenessProtocol from "y-protocols/awareness";
import * as Y from "yjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CLAIMS_HEADER } from "../src/guard";
import { MAX_AWARENESS_BYTES, MAX_DOC_BYTES, MAX_MESSAGE_BYTES, MAX_STRIKES, MESSAGE_BURST, Room, CLOSE_EXPIRED, CLOSE_REFUSED, CLOSE_TOO_BIG, CLOSE_TOO_FAST } from "../src/room";

const ROOM = "planogram:abcDEF12:6f1c9a8e-1d2b-4c3d-8e9f-0a1b2c3d4e5f";

type FakeState = { identity?: unknown; access?: string; exp?: number; clientIds?: number[] };
function fakeSocket(id: string, access: "read" | "write" = "write") {
  const sock = {
    id,
    state: { identity: { userId: id, name: id, initials: id[0] }, access, exp: Math.floor(Date.now() / 1000) + 600 } as FakeState | null,
    readyState: 1,
    close: vi.fn(),
    send: vi.fn(),
    setState(fn: unknown) {
      this.state = typeof fn === "function" ? (fn as (p: FakeState | null) => FakeState)(this.state) : (fn as FakeState);
      return this.state;
    },
  };
  return sock;
}
type Fake = ReturnType<typeof fakeSocket>;

let room: Room;
let sockets: Fake[];

beforeEach(async () => {
  sockets = [];
  const storage = new Map<string, unknown>();
  const ctx = {
    id: { name: ROOM },
    storage: { get: async (k: string) => storage.get(k), put: vi.fn(async (k: string, v: unknown) => void storage.set(k, v)), getAlarm: async () => null, setAlarm: vi.fn(async () => {}) },
    blockConcurrencyWhile: async (f: () => Promise<void>) => f(),
    getWebSockets: () => [],
  };
  room = new Room(ctx as never, {} as never);
  (room as unknown as { getConnections: () => Fake[] }).getConnections = () => sockets;
  vi.spyOn(room as unknown as { broadcastCustomMessage(): void }, "broadcastCustomMessage").mockImplementation(() => {});
  vi.spyOn(room as unknown as { sendCustomMessage(): void }, "sendCustomMessage").mockImplementation(() => {});
  await room.onStart();
});

const add = (id: string, access: "read" | "write" = "write") => {
  const s = fakeSocket(id, access);
  sockets.push(s);
  return s;
};
const send = (s: Fake, bytes: Uint8Array) => room.onMessage(s as never, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);

/** A sync "update" message carrying an edit made in a scratch doc. */
function syncUpdate(): Uint8Array {
  const d = new Y.Doc();
  d.getMap("m").set("k", "v");
  const u = Y.encodeStateAsUpdate(d);
  // type 0 (sync), sub-type 2 (update), varuint8array
  return new Uint8Array([0, 2, ...varLen(u.byteLength), ...u]);
}
function varLen(n: number): number[] {
  const out: number[] = [];
  while (n > 127) {
    out.push(128 | (n & 127));
    n = Math.floor(n / 128);
  }
  out.push(n);
  return out;
}
function awarenessMsg(clientId: number, state: unknown = { a: 1 }): Uint8Array {
  const doc = new Y.Doc();
  doc.clientID = clientId;
  const aw = new awarenessProtocol.Awareness(doc);
  aw.setLocalState(state as Record<string, unknown>);
  const body = awarenessProtocol.encodeAwarenessUpdate(aw, [clientId]);
  aw.destroy();
  return new Uint8Array([1, ...varLen(body.byteLength), ...body]);
}
const stateOf = (id: number) => room.document.awareness.getStates().get(id);

describe("read-only sockets", () => {
  it("cannot write the doc; a writer can", () => {
    const reader = add("reader", "read");
    const writer = add("writer", "write");
    send(reader, syncUpdate());
    expect(room.document.getMap("m").get("k")).toBeUndefined();
    send(writer, syncUpdate());
    expect(room.document.getMap("m").get("k")).toBe("v");
  });
});

describe("connect claims", () => {
  const ctx = (headers: Record<string, string>) => ({ request: new Request("https://x/", { headers }) });
  it("refuses a socket with no claims header with 4003", async () => {
    const s = add("a");
    await room.onConnect(s as never, ctx({}) as never);
    expect(s.close).toHaveBeenCalledWith(CLOSE_REFUSED, "refused");
  });
  it("refuses claims for another room with 4003", async () => {
    const s = add("a");
    const claims = { sub: "u", name: "A", initials: "A", room: "planogram:other:x", access: "write", exp: Math.floor(Date.now() / 1000) + 600 };
    await room.onConnect(s as never, ctx({ [CLAIMS_HEADER]: JSON.stringify(claims) }) as never);
    expect(s.close).toHaveBeenCalledWith(CLOSE_REFUSED, "refused");
  });
});

describe("token expiry alarm", () => {
  it("closes expired sockets with 4001 and keeps live ones", async () => {
    const old = add("old");
    old.state!.exp = Math.floor(Date.now() / 1000) - 1;
    const fresh = add("fresh");
    await room.onAlarm();
    expect(old.close).toHaveBeenCalledWith(CLOSE_EXPIRED, "token expired");
    expect(fresh.close).not.toHaveBeenCalled();
  });
});

describe("awareness ownership", () => {
  it("binds the first clientID and relays it", () => {
    const a = add("a");
    send(a, awarenessMsg(111));
    expect(stateOf(111)).toEqual({ a: 1 });
    expect(a.state!.clientIds).toEqual([111]);
  });
  it("drops an update for another socket's clientID, and its removal", () => {
    const a = add("a");
    const b = add("b");
    send(a, awarenessMsg(111, { who: "a" }));
    send(b, awarenessMsg(222));
    a.send.mockClear();
    send(b, awarenessMsg(111, { who: "spoof" }));
    expect(stateOf(111)).toEqual({ who: "a" });
    expect(a.send).not.toHaveBeenCalled();
    send(b, awarenessMsg(111, null));
    expect(stateOf(111)).toEqual({ who: "a" });
  });
  it("gives a socket one clientID only", () => {
    const a = add("a");
    send(a, awarenessMsg(111));
    send(a, awarenessMsg(333));
    expect(stateOf(333)).toBeUndefined();
    expect(a.state!.clientIds).toEqual([111]);
  });
  it("refuses to claim an id another socket holds before it has none of its own", () => {
    const a = add("a");
    const b = add("b");
    send(a, awarenessMsg(111));
    send(b, awarenessMsg(111, { who: "spoof" }));
    expect(stateOf(111)).toEqual({ a: 1 });
    expect(b.state!.clientIds).toBeUndefined();
  });
  it("drops a malformed awareness message", () => {
    const a = add("a");
    send(a, new Uint8Array([1, 50, 1, 2]));
    expect(room.document.awareness.getStates().size).toBe(0);
  });
});

describe("size caps", () => {
  it("closes 1009 and ignores a message over the cap", () => {
    const a = add("a");
    const big = new Uint8Array(MAX_MESSAGE_BYTES + 1);
    big[0] = 0;
    send(a, big);
    expect(a.close).toHaveBeenCalledWith(CLOSE_TOO_BIG, "too big");
  });
  it("drops an awareness message over its smaller cap, without closing", () => {
    const a = add("a");
    send(a, awarenessMsg(111, { pad: "x".repeat(MAX_AWARENESS_BYTES) }));
    expect(stateOf(111)).toBeUndefined();
    expect(a.close).not.toHaveBeenCalled();
  });
  it("does not save a document over the cap, and logs once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    room.document.getMap("m").set("big", "x".repeat(MAX_DOC_BYTES + 10));
    await room.onSave();
    await room.onSave();
    expect(Y.encodeStateAsUpdate(room.document).byteLength).toBeGreaterThan(MAX_DOC_BYTES);
    expect((room as never as { ctx: { storage: { put: ReturnType<typeof vi.fn> } } }).ctx.storage.put).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
  it("saves a normal document", async () => {
    room.document.getMap("m").set("k", "v");
    await room.onSave();
    expect((room as never as { ctx: { storage: { put: ReturnType<typeof vi.fn> } } }).ctx.storage.put).toHaveBeenCalledTimes(1);
  });
});

describe("rate limit", () => {
  it("lets a burst through, drops the excess, and closes 4008 after a run of drops", () => {
    const a = add("a");
    const msg = new Uint8Array([0, 0, 0]); // sync step 1 with empty state vector: harmless
    for (let i = 0; i < MESSAGE_BURST; i++) send(a, msg);
    expect(a.close).not.toHaveBeenCalled();
    for (let i = 0; i < MAX_STRIKES - 1; i++) send(a, msg);
    expect(a.close).not.toHaveBeenCalled();
    send(a, msg);
    expect(a.close).toHaveBeenCalledWith(CLOSE_TOO_FAST, "too fast");
  });
  it("drops the excess without relaying it", () => {
    const a = add("a");
    for (let i = 0; i < MESSAGE_BURST; i++) send(a, new Uint8Array([0, 0, 0]));
    const b = add("b");
    send(a, awarenessMsg(111));
    expect(stateOf(111)).toBeUndefined();
    expect(b.send).not.toHaveBeenCalled();
  });
});
