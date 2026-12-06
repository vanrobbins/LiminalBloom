import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { makeKeyPair } from "../../workers/realtime/test/sign";

import { purgeRooms } from "./purge-rooms";

const rooms = ["store:abcdefgh", "planogram:abcdefgh:6f1c9a8e-1d2b-4c3d-8e9f-0a1b2c3d4e5f"];

beforeAll(async () => {
  vi.stubEnv("REALTIME_SIGNING_KEY", (await makeKeyPair()).privateKey);
});
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_REALTIME_HOST", "realtime.example.test");
});

const answer = (status: number) => vi.fn<typeof fetch>(async () => new Response(null, { status }));

describe("purgeRooms", () => {
  it("is done with no Worker host, and sends nothing", async () => {
    vi.stubEnv("NEXT_PUBLIC_REALTIME_HOST", "");
    const fetcher = answer(404);
    expect(await purgeRooms(rooms, fetcher)).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("posts a bearer purge token to each room's path on the Worker, and is done on 204", async () => {
    const fetcher = answer(204);
    expect(await purgeRooms(rooms, fetcher)).toBe(true);
    expect(fetcher.mock.calls.map((c) => c[0]).sort()).toEqual(rooms.map((r) => `https://realtime.example.test/parties/room/${r}`).sort());
    const init = fetcher.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer \S+\.\S+\.\S+$/);
  });

  it("uses http only for localhost", async () => {
    vi.stubEnv("NEXT_PUBLIC_REALTIME_HOST", "localhost:8787");
    const fetcher = answer(204);
    await purgeRooms(["store:abcdefgh"], fetcher);
    expect(fetcher.mock.calls[0][0]).toBe("http://localhost:8787/parties/room/store:abcdefgh");
  });

  it("is not done on a 404 from an old Worker, a 403, a timeout or a network error", async () => {
    expect(await purgeRooms(rooms, answer(404))).toBe(false);
    expect(await purgeRooms(rooms, answer(403))).toBe(false);
    expect(await purgeRooms(rooms, vi.fn<typeof fetch>(async () => { throw new DOMException("timed out", "TimeoutError"); }))).toBe(false);
    expect(await purgeRooms(rooms, vi.fn<typeof fetch>(async () => { throw new TypeError("fetch failed"); }))).toBe(false);
  });

  it("waits its Retry-After on a 429 and tries the room again, up to twice, then gives up", async () => {
    const wait = vi.fn(async () => {});
    const once = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "2" } })).mockResolvedValue(new Response(null, { status: 204 }));
    expect(await purgeRooms(["store:abcdefgh"], once, wait)).toBe(true);
    expect(once).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledWith(2000);
    const always = vi.fn<typeof fetch>(async () => new Response(null, { status: 429, headers: { "Retry-After": "60" } }));
    expect(await purgeRooms(["store:abcdefgh"], always, wait)).toBe(false);
    expect(always).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenLastCalledWith(3000);
  });

  it("is not done when one room of several fails, and still tries the others", async () => {
    const fetcher = vi.fn<typeof fetch>(async (url) => new Response(null, { status: String(url).includes("planogram") ? 404 : 204 }));
    expect(await purgeRooms(rooms, fetcher)).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
