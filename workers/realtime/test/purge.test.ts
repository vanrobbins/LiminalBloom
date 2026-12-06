// The room purge (0.8.10 spec §4.4): a 60 s purge token on a POST deletes a room's storage and closes its sockets; the same token
// cannot open a socket, and a read or write token cannot purge. Guard and Room are tested directly; `wrangler dev` covers routing.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";

import { checkConnect, checkPurge, CLAIMS_HEADER, hasPurgeToken, type GuardEnv } from "../src/guard";
import { CLOSE_REFUSED, Room } from "../src/room";
import { importPrivate, makeKeyPair, signToken } from "./sign";

const ROOM = "planogram:abcDEF12:6f1c9a8e-1d2b-4c3d-8e9f-0a1b2c3d4e5f";
const now = () => Math.floor(Date.now() / 1000);

let env: GuardEnv;
let priv: CryptoKey;
beforeAll(async () => {
  const pair = await makeKeyPair();
  env = { REALTIME_PUBLIC_KEY: pair.publicKey, ALLOWED_ORIGINS: "https://liminalbloom.app" };
  priv = await importPrivate(pair.privateKey);
});

const token = (access: string, room = ROOM, exp = now() + 60) => signToken({ sub: "system", name: "", initials: "", room, access, aud: "realtime", iat: now(), exp }, priv);
const post = (bearer: string | null) => new Request(`https://realtime.liminalbloom.app/parties/room/${ROOM}`, { method: "POST", headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} });

describe("checkPurge", () => {
  it("forwards a purge token for this room with its claims", async () => {
    const out = await checkPurge(post(await token("purge")), ROOM, env);
    expect(out).toBeInstanceOf(Request);
    expect(JSON.parse((out as Request).headers.get(CLAIMS_HEADER) ?? "{}")).toMatchObject({ access: "purge", room: ROOM });
  });

  it("refuses an unsigned POST, a read or write token, another room, an expired token and junk with a bare 403", async () => {
    for (const bearer of [null, await token("read"), await token("write"), await token("purge", "store:abcDEF12"), await token("purge", ROOM, now() - 5), "not.a.token"]) {
      const out = await checkPurge(post(bearer), ROOM, env);
      expect(out).toBeInstanceOf(Response);
      expect((out as Response).status).toBe(403);
    }
  });

  it("does not take the token from the query string", async () => {
    const t = await token("purge");
    const out = await checkPurge(new Request(`https://realtime.liminalbloom.app/parties/room/${ROOM}?token=${t}`, { method: "POST" }), ROOM, env);
    expect((out as Response).status).toBe(403);
  });
});

describe("hasPurgeToken (the limiter exemption)", () => {
  it("is true only for a POST with a good purge token for the room in the path", async () => {
    expect(await hasPurgeToken(post(await token("purge")), env)).toBe(true);
    for (const bearer of [null, await token("read"), await token("write"), await token("purge", "store:abcDEF12"), await token("purge", ROOM, now() - 5), "not.a.token"]) {
      expect(await hasPurgeToken(post(bearer), env)).toBe(false);
    }
    const get = new Request(`https://realtime.liminalbloom.app/parties/room/${ROOM}`, { headers: { Authorization: `Bearer ${await token("purge")}` } });
    expect(await hasPurgeToken(get, env)).toBe(false);
  });
});

describe("a purge token cannot open a socket", () => {
  it("is refused on the upgrade, where a read token passes", async () => {
    const upgrade = async (access: string) => new Request(`https://realtime.liminalbloom.app/parties/room/${ROOM}?token=${await token(access)}`, { headers: { Origin: "https://liminalbloom.app" } });
    const refused = await checkConnect(await upgrade("purge"), ROOM, env);
    expect(refused).toBeInstanceOf(Response);
    expect((refused as Response).status).toBe(403);
    expect(await checkConnect(await upgrade("read"), ROOM, env)).toBeInstanceOf(Request);
  });
});

describe("Room.onRequest", () => {
  let room: Room;
  let storage: Map<string, unknown>;
  let sockets: { close: ReturnType<typeof vi.fn> }[];
  const forwarded = async (access: string, room_ = ROOM, method = "POST") => {
    const r = new Request(`https://x/parties/room/${ROOM}`, { method });
    r.headers.set(CLAIMS_HEADER, JSON.stringify({ sub: "system", name: "", initials: "", room: room_, access, aud: "realtime", iat: now(), exp: now() + 60 }));
    return r;
  };

  beforeEach(async () => {
    storage = new Map([["doc", Y.encodeStateAsUpdate(new Y.Doc())]]);
    sockets = [{ close: vi.fn() }, { close: vi.fn() }];
    const ctx = {
      id: { name: ROOM },
      storage: { get: async (k: string) => storage.get(k), put: vi.fn(async (k: string, v: unknown) => void storage.set(k, v)), deleteAll: vi.fn(async () => storage.clear()), getAlarm: async () => null, setAlarm: vi.fn(async () => {}) },
      blockConcurrencyWhile: async (f: () => Promise<void>) => f(),
      getWebSockets: () => [],
    };
    room = new Room(ctx as never, {} as never);
    (room as unknown as { getConnections: () => unknown[] }).getConnections = () => sockets;
    await room.onStart();
    // Arrives as an update from a client, so the room's own doc holds a generic type, as in production.
    const client = new Y.Doc();
    client.getMap("m").set("k", "v");
    Y.applyUpdate(room.document, Y.encodeStateAsUpdate(client));
  });

  it("closes every socket, empties the doc, deletes the storage and answers 204", async () => {
    const res = await room.onRequest(await forwarded("purge"));
    expect(res.status).toBe(204);
    // Only the tombstone is left, so a woken room stays refused.
    expect([...storage.keys()]).toEqual(["purged"]);
    for (const s of sockets) expect(s.close).toHaveBeenCalledWith(CLOSE_REFUSED, "room deleted");
    expect(room.document.getMap("m").size).toBe(0);
    // A debounced save after the purge must not bring the storage back.
    await room.onSave();
    expect([...storage.keys()]).toEqual(["purged"]);
  });

  it("refuses a socket after the purge, and again after the room is evicted and wakes", async () => {
    await room.onRequest(await forwarded("purge"));
    const claims = { sub: "u", name: "A", initials: "A", room: ROOM, access: "write", exp: now() + 600 };
    const ctx = { request: new Request("https://x/", { headers: { [CLAIMS_HEADER]: JSON.stringify(claims) } }) };
    const s = { id: "late", close: vi.fn(), setState: vi.fn(), state: null };
    await room.onConnect(s as never, ctx as never);
    expect(s.close).toHaveBeenCalledWith(CLOSE_REFUSED, "refused");
    const again = new Room({ id: { name: ROOM }, storage: { get: async (k: string) => storage.get(k), put: async () => {}, deleteAll: async () => {}, getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: async (f: () => Promise<void>) => f(), getWebSockets: () => [] } as never, {} as never);
    await again.onStart();
    const s2 = { id: "late2", close: vi.fn(), setState: vi.fn(), state: null };
    await again.onConnect(s2 as never, ctx as never);
    expect(s2.close).toHaveBeenCalledWith(CLOSE_REFUSED, "refused");
  });

  it("refuses without purge claims, for another room, or on another method, and touches nothing", async () => {
    for (const request of [await forwarded("write"), await forwarded("purge", "store:abcDEF12"), await forwarded("purge", ROOM, "GET"), new Request("https://x/", { method: "POST" })]) {
      expect((await room.onRequest(request)).status).toBe(403);
    }
    expect(storage.size).toBe(1);
    for (const s of sockets) expect(s.close).not.toHaveBeenCalled();
  });
});
