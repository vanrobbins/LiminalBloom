// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Y from "yjs";

type Listener = (...args: unknown[]) => void;

const { h, FakeProvider } = vi.hoisted(() => {
  const providers: InstanceType<typeof FakeProvider>[] = [];
  /** Stands in for YProvider: records how it was made and lets a test play the Worker's side. */
  class FakeProvider {
    listeners = new Map<string, Set<Listener>>();
    wsconnected = false;
    states = new Map<number, unknown>();
    awareness = {
      getStates: () => this.states,
      getLocalState: () => null,
      setLocalState: () => {},
      on: vi.fn(),
      off: vi.fn(),
    };
    disconnect = vi.fn(() => {
      if (this.wsconnected) this.drop();
    });
    connect = vi.fn(async () => {});
    destroy = vi.fn();
    constructor(
      public host: string,
      public room: string,
      public doc: Y.Doc,
      public options: { party?: string; disableBc?: boolean; params: () => Promise<Record<string, string | undefined>> },
    ) {
      providers.push(this);
    }
    on(event: string, fn: Listener) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event)!.add(fn);
    }
    off(event: string, fn: Listener) {
      this.listeners.get(event)?.delete(fn);
    }
    emit(event: string, ...args: unknown[]) {
      for (const fn of this.listeners.get(event) ?? []) fn(...args);
    }
    /** The socket opens and the room says hello. */
    open(access: "read" | "write" = "write") {
      this.wsconnected = true;
      this.emit("status", { status: "connected" });
      this.emit("custom-message", JSON.stringify({ t: "hello", access }));
    }
    drop() {
      this.wsconnected = false;
      this.emit("status", { status: "disconnected" });
    }
    peers(peers: unknown[]) {
      this.emit("custom-message", JSON.stringify({ t: "peers", peers }));
    }
  }
  return { h: { providers }, FakeProvider };
});

vi.mock("y-partyserver/provider", () => ({ default: FakeProvider }));

import { HIDDEN_KEEP_ALIVE_MS, joinRoom, LOST_CONNECTION_MS } from "./client";

const join = (room = "store:x") => {
  const r = joinRoom(room);
  return { room: r, p: h.providers.at(-1)! };
};

let visibility: DocumentVisibilityState = "visible";

describe("joinRoom", () => {
  beforeEach(() => {
    h.providers.length = 0;
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ token: "tok" }), { status: 200 })));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("joins the room party with cross-tab sync off", () => {
    const { p } = join("planogram:s:f");
    expect(p.room).toBe("planogram:s:f");
    expect(p.options).toMatchObject({ party: "room", disableBc: true });
  });

  it("fetches a fresh token for this room on every connect", async () => {
    const { p } = join("store:x");
    expect(await p.options.params()).toEqual({ token: "tok" });
    expect(await p.options.params()).toEqual({ token: "tok" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetch).mock.calls[0]).toEqual(["/api/realtime/auth", expect.objectContaining({ method: "POST", body: JSON.stringify({ room: "store:x" }) })]);
  });

  it("connects without a token when the route fails, so the provider retries", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 502 }));
    const { p } = join();
    expect(await p.options.params()).toEqual({ token: undefined });
    vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    expect(await p.options.params()).toEqual({ token: undefined });
  });

  it("stops for good when the route refuses, and shows paused", async () => {
    vi.useFakeTimers();
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 403 }));
    const { room, p } = join();
    await p.options.params();
    vi.advanceTimersByTime(0);
    expect(p.disconnect).toHaveBeenCalledTimes(1);
    expect(room.status()).toBe("paused");
  });

  it("is live only once the room has said hello, and writes only with write access", () => {
    const { room, p } = join();
    expect(room.status()).toBe("connecting");
    p.wsconnected = true;
    p.emit("status", { status: "connected" });
    expect(room.status()).toBe("connecting");
    expect(room.canWrite()).toBe(false);
    p.emit("custom-message", JSON.stringify({ t: "hello", access: "write" }));
    expect(room.status()).toBe("live");
    expect(room.canWrite()).toBe(true);
  });

  it("refuses to write the doc when the connection is read-only", () => {
    const { room, p } = join();
    p.open("read");
    const fn = vi.fn();
    expect(room.transact(fn)).toBe(false);
    expect(fn).not.toHaveBeenCalled();
  });

  it("writes the doc when it can", () => {
    const { room, p } = join();
    p.open("write");
    expect(room.transact((d) => d.getMap("m").set("a", 1))).toBe(true);
    expect(room.doc.getMap("m").get("a")).toBe(1);
  });

  it("shows a lost connection as paused only after the delay, and tells the screen when it does", () => {
    vi.useFakeTimers();
    const { room, p } = join();
    const seen = vi.fn();
    room.onStatus(seen);
    p.open();
    p.drop();
    expect(room.status()).toBe("connecting");
    expect(room.canWrite()).toBe(false);
    vi.advanceTimersByTime(LOST_CONNECTION_MS - 1);
    expect(room.status()).toBe("connecting");
    seen.mockClear();
    vi.advanceTimersByTime(1);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(room.status()).toBe("paused");
    p.open();
    expect(room.status()).toBe("live");
    // A short blip never shows.
    p.drop();
    vi.advanceTimersByTime(2000);
    p.open();
    seen.mockClear();
    vi.advanceTimersByTime(10_000);
    expect(seen).not.toHaveBeenCalled();
    expect(room.status()).toBe("live");
  });

  it("keeps a hidden tab connected past the 5 minutes after which it shows Away, then drops it and rejoins when shown", () => {
    vi.useFakeTimers();
    const { room, p } = join();
    p.open();
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(HIDDEN_KEEP_ALIVE_MS - 1);
    expect(p.disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(p.disconnect).toHaveBeenCalledTimes(1);
    expect(room.status()).toBe("paused");
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(p.connect).toHaveBeenCalledTimes(1);
    expect(room.status()).toBe("connecting");
  });

  it("a tab shown again before the keep-alive never drops", () => {
    vi.useFakeTimers();
    const { p } = join();
    p.open();
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(60_000);
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(HIDDEN_KEEP_ALIVE_MS);
    expect(p.disconnect).not.toHaveBeenCalled();
    expect(p.connect).not.toHaveBeenCalled();
  });

  it("takes identity from the Worker's peers list, not from the awareness payload, and leaves out itself", () => {
    const { room, p } = join();
    const seen = vi.fn();
    room.onPeers(seen);
    p.states.set(111, { userId: "someone-else", name: "Fake" });
    p.peers([
      { clientId: 111, userId: "real-user", name: "Real", initials: "RU" },
      { clientId: room.doc.clientID, userId: "me", name: "Me", initials: "M" },
    ]);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(room.peers()).toEqual([{ clientId: 111, userId: "real-user", name: "Real", initials: "RU", state: { userId: "someone-else", name: "Fake" } }]);
  });

  it("forgets peers when the connection drops", () => {
    const { room, p } = join();
    p.open();
    p.peers([{ clientId: 5, userId: "u", name: "U", initials: "U" }]);
    p.drop();
    expect(room.peers()).toEqual([]);
  });

  it("ignores messages it does not understand", () => {
    const { room, p } = join();
    p.emit("custom-message", "not json");
    p.emit("custom-message", JSON.stringify({ t: "other" }));
    expect(room.status()).toBe("connecting");
  });

  it("reconnect drops the connection and asks to connect again (a new token is fetched on connect)", () => {
    const { room, p } = join();
    p.open("read");
    expect(room.canWrite()).toBe(false);
    room.reconnect();
    expect(p.disconnect).toHaveBeenCalledTimes(1);
    expect(p.connect).toHaveBeenCalledTimes(1);
    expect(room.status()).toBe("connecting");
    p.open("write");
    expect(room.canWrite()).toBe(true);
  });

  it("leave unsubscribes everything, then destroys the provider and the doc", () => {
    const { room, p } = join();
    const fn = vi.fn();
    room.onStatus(fn);
    room.onPeers(fn);
    const destroyed = vi.fn();
    room.doc.on("destroy", destroyed);
    room.leave();
    p.open();
    p.peers([]);
    expect(fn).not.toHaveBeenCalled();
    expect(p.awareness.off).toHaveBeenCalledTimes(1);
    expect(p.destroy).toHaveBeenCalledTimes(1);
    expect(destroyed).toHaveBeenCalledTimes(1);
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
  });
});
