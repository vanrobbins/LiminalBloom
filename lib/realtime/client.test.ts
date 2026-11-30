import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";

const h = vi.hoisted(() => ({
  state: {
    status: "connected",
    canWrite: true,
    others: [] as { connectionId: number; id: string; info: unknown }[],
    states: new Map<number, unknown>(),
    actorToClientMap: new Map<number, number>(),
  },
  leave: vi.fn(),
  subscribeOff: vi.fn(),
  awarenessOn: vi.fn(),
  awarenessOff: vi.fn(),
  options: [] as Record<string, unknown>[],
  subs: new Map<string, () => void>(),
}));

vi.mock("@liveblocks/client", () => ({
  createClient: (options: Record<string, unknown>) => {
    h.options.push(options);
    return {
      enterRoom: () => ({
        leave: h.leave,
        room: {
          getStatus: () => h.state.status,
          getSelf: () => ({ canWrite: h.state.canWrite }),
          getOthers: () => h.state.others,
          subscribe: (event: string, fn: () => void) => {
            h.subs.set(event, fn);
            return h.subscribeOff;
          },
        },
      }),
    };
  },
}));

const doc = new Y.Doc();
vi.mock("@liveblocks/yjs", () => ({
  getYjsProviderForRoom: () => ({
    getYDoc: () => doc,
    awareness: {
      getStates: () => h.state.states,
      getLocalState: () => null,
      setLocalState: () => {},
      on: h.awarenessOn,
      off: h.awarenessOff,
      get actorToClientMap() {
        return h.state.actorToClientMap;
      },
    },
  }),
}));

import { joinRoom } from "./client";

describe("joinRoom", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(h.state, { status: "connected", canWrite: true, others: [], states: new Map(), actorToClientMap: new Map() });
  });

  it("maps Liveblocks statuses to ours", () => {
    const room = joinRoom("store:x");
    const map: Record<string, string> = { initial: "connecting", connecting: "connecting", connected: "live", reconnecting: "connecting", disconnected: "paused" };
    for (const [from, to] of Object.entries(map)) {
      h.state.status = from;
      expect(room.status(), from).toBe(to);
    }
  });

  it("shows reconnecting as paused only after the lost-connection delay, and tells the screen when it does", () => {
    vi.useFakeTimers();
    try {
      joinRoom("store:x");
      expect(h.options[0]).toMatchObject({ lostConnectionTimeout: 5000 });
      const room = joinRoom("store:y");
      const seen = vi.fn();
      room.onStatus(seen);
      h.state.status = "reconnecting";
      h.subs.get("status")!();
      expect(room.status()).toBe("connecting");
      vi.advanceTimersByTime(4999);
      expect(room.status()).toBe("connecting");
      seen.mockClear();
      vi.advanceTimersByTime(1);
      expect(seen).toHaveBeenCalledTimes(1);
      expect(room.status()).toBe("paused");
      h.state.status = "connected";
      h.subs.get("status")!();
      expect(room.status()).toBe("live");
      // A short blip never shows.
      h.state.status = "reconnecting";
      h.subs.get("status")!();
      vi.advanceTimersByTime(2000);
      h.state.status = "connected";
      h.subs.get("status")!();
      seen.mockClear();
      vi.advanceTimersByTime(10_000);
      expect(seen).not.toHaveBeenCalled();
      expect(room.status()).toBe("live");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a hidden tab connected past the 5 minutes after which it shows Away", () => {
    joinRoom("store:x");
    expect(h.options[0]).toMatchObject({ authEndpoint: "/api/realtime/auth", backgroundKeepAliveTimeout: 360_000, badgeLocation: "bottom-left" });
  });

  it("takes identity from the token, not from the awareness payload", () => {
    h.state.others = [{ connectionId: 7, id: "real-user", info: { name: "Real", initials: "RU" } }];
    h.state.actorToClientMap.set(7, 111);
    h.state.states.set(111, { userId: "someone-else", name: "Fake" });
    const [peer] = joinRoom("store:x").peers();
    expect(peer).toEqual({ clientId: 111, userId: "real-user", name: "Real", initials: "RU", state: { userId: "someone-else", name: "Fake" } });
  });

  it("leaves out a connection with no awareness mapping yet", () => {
    h.state.others = [{ connectionId: 8, id: "u", info: {} }];
    expect(joinRoom("store:x").peers()).toEqual([]);
  });

  it("refuses to write the doc when the connection is read-only", () => {
    h.state.canWrite = false;
    const fn = vi.fn();
    expect(joinRoom("store:x").transact(fn)).toBe(false);
    expect(fn).not.toHaveBeenCalled();
  });

  it("writes the doc when it can", () => {
    expect(joinRoom("store:x").transact((d) => d.getMap("m").set("a", 1))).toBe(true);
    expect(doc.getMap("m").get("a")).toBe(1);
  });

  it("leave unsubscribes everything, then leaves the room", () => {
    const room = joinRoom("store:x");
    room.onStatus(() => {});
    room.onPeers(() => {});
    room.leave();
    expect(h.subscribeOff).toHaveBeenCalledTimes(2);
    expect(h.awarenessOff).toHaveBeenCalledTimes(1);
    expect(h.leave).toHaveBeenCalledTimes(1);
    expect(Math.max(...h.subscribeOff.mock.invocationCallOrder)).toBeLessThan(h.leave.mock.invocationCallOrder[0]);
  });
});
