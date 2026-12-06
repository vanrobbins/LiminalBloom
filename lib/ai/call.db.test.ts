// `callAi` against the dev database with a fake fetch: the order of its checks, the log row each call leaves, the daily limit and its race.

import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { aiRequests, storeSettings } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { createStoreKey } from "@/lib/store-keys";

import { callAi } from "./call";
import { saveConnection, setDailyCap, type AiActor } from "./connection";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});
afterEach(() => vi.unstubAllEnvs());

const KEY = "sk-ant-api03-SECRETSECRETSECRET-wxyz";
const request = { purpose: "auto_build", messages: [{ role: "user" as const, content: "Hi" }], maxTokens: 50 };
const ok = () => new Response(JSON.stringify({ content: [{ type: "text", text: "Hello" }], stop_reason: "end_turn", usage: { input_tokens: 9, output_tokens: 4 } }), { status: 200 });
const fakeFetch = (make: () => Response | Promise<Response> = ok) => vi.fn(async (..._a: Parameters<typeof fetch>) => make());

async function setup(label: string, { connect = true, cap = null as number | null } = {}): Promise<AiActor> {
  vi.stubEnv("AI_ENABLED", "1");
  const storeId = await makeStore(label);
  await createStoreKey(storeId);
  const person = await makePerson(storeId, null);
  const actor = { storeId, userId: person.userId, name: "Jo" };
  if (connect) {
    await saveConnection(actor, { provider: "anthropic", key: KEY, model: "claude-sonnet-5-5", expectedVersion: 0 });
    if (cap !== null) await setDailyCap(actor, cap, null, 1);
  }
  return actor;
}
const call = (a: AiActor, f: ReturnType<typeof fakeFetch>, now?: Date) => callAi(a.storeId, { userId: a.userId, name: a.name }, request, { fetch: f as never, now });
const rowsOf = (a: AiActor) => db.select().from(aiRequests).where(eq(aiRequests.storeId, a.storeId));

describe("before any row", () => {
  it("answers off when AI_ENABLED is not 1, with no row and no fetch", async () => {
    const a = await setup("call-off");
    vi.stubEnv("AI_ENABLED", "");
    const f = fakeFetch();
    expect(await call(a, f)).toEqual({ ok: false, reason: "off", message: "AI is turned off for the app right now.", requestId: null });
    expect(f).not.toHaveBeenCalled();
    expect(await rowsOf(a)).toEqual([]);
  });

  it("answers not_connected with no connection, and asks to reconnect when the key cannot be opened", async () => {
    const a = await setup("call-none", { connect: false });
    const f = fakeFetch();
    expect(await call(a, f)).toMatchObject({ ok: false, reason: "not_connected", requestId: null, message: "AI isn't connected for this store yet." });
    await saveConnection(a, { provider: "anthropic", key: KEY, model: "claude-sonnet-5-5", expectedVersion: 0 });
    const { storeAiConnections } = await import("@/db/schema");
    await db.update(storeAiConnections).set({ sealedKey: "k9.damaged" }).where(eq(storeAiConnections.storeId, a.storeId));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await call(a, f)).toMatchObject({ ok: false, reason: "key_unreadable", message: "Ask your Store Manager to reconnect AI." });
    log.mockRestore();
    expect(f).not.toHaveBeenCalled();
    expect(await rowsOf(a)).toEqual([]);
  });

  it("throws on a bad request shape, before touching anything", async () => {
    const a = await setup("call-shape");
    const bad = [{ ...request, purpose: "Bad Purpose" }, { ...request, maxTokens: 9000 }, { ...request, maxTokens: 0 }, { ...request, messages: [] }];
    for (const r of bad) await expect(callAi(a.storeId, { userId: a.userId, name: "Jo" }, r, { fetch: fakeFetch() as never })).rejects.toThrow();
    expect(await rowsOf(a)).toEqual([]);
  });
});

describe("a call that goes out", () => {
  it("writes one row with the tokens, sends the stored key and model, and returns the text without the key", async () => {
    const a = await setup("call-ok");
    const f = fakeFetch();
    const result = await call(a, f);
    expect(result).toMatchObject({ ok: true, text: "Hello", truncated: false, tokensIn: 9, tokensOut: 4 });
    expect(f).toHaveBeenCalledTimes(1);
    const init = f.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
    expect(JSON.parse(init.body as string)).toMatchObject({ model: "claude-sonnet-5-5", max_tokens: 50 });
    const rows = await rowsOf(a);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ outcome: "ok", tokensIn: 9, tokensOut: 4, purpose: "auto_build", personName: "Jo", userId: a.userId, provider: "anthropic", model: "claude-sonnet-5-5" });
    expect(rows[0].finishedAt).not.toBeNull();
    expect(result.ok && result.requestId).toBe(rows[0].id);
    expect(JSON.stringify([result, rows])).not.toContain("SECRET");
  });

  it("closes the row with the provider's outcome and returns plain words: 401, 429, a timeout, junk", async () => {
    const a = await setup("call-fail");
    const cases: [() => Response, string, string][] = [
      [() => new Response(`{"error":{"message":"bad ${KEY}"}}`, { status: 401 }), "key_rejected", "Anthropic didn't accept this key. Check it and try again."],
      [() => new Response("{}", { status: 429 }), "rate_limited", "Anthropic is busy for this key. Try again in a minute."],
      [() => { throw new DOMException("slow", "TimeoutError"); }, "timeout", "Couldn't reach Anthropic. Try again."],
      [() => new Response("<html>", { status: 200 }), "bad_response", "Anthropic sent something unexpected. Try again."],
    ];
    for (const [make, reason, message] of cases) {
      const result = await call(a, fakeFetch(make));
      expect(result).toMatchObject({ ok: false, reason, message });
      expect(JSON.stringify(result)).not.toContain("SECRET");
    }
    const rows = await rowsOf(a);
    expect(rows.map((r) => r.outcome).sort()).toEqual(["bad_response", "key_rejected", "rate_limited", "timeout"]);
    expect(rows.every((r) => r.finishedAt !== null && r.tokensIn === 0)).toBe(true);
  });
});

describe("the daily limit", () => {
  it("lets the limit's worth through, then writes a capped row with no fetch, and does not count capped rows", async () => {
    const a = await setup("call-cap", { cap: 2 });
    const f = fakeFetch();
    expect(await call(a, f)).toMatchObject({ ok: true });
    expect(await call(a, f)).toMatchObject({ ok: true });
    const third = await call(a, f);
    expect(third).toMatchObject({ ok: false, reason: "capped", message: "You've used today's 2 AI requests. More tomorrow." });
    expect(await call(a, f)).toMatchObject({ reason: "capped" });
    expect(f).toHaveBeenCalledTimes(2);
    const capped = (await rowsOf(a)).filter((r) => r.outcome === "capped");
    expect(capped).toHaveLength(2);
    expect(!third.ok && third.requestId).toBe(capped.find((r) => r.id === (!third.ok && third.requestId))?.id);
    // Two capped rows sit in the log. Raise the limit by one: only the two real requests count, so exactly one more fits.
    expect(await setDailyCap(a, 3, 2, 2)).toMatchObject({ ok: true });
    expect(await call(a, f)).toMatchObject({ ok: true });
    expect(await call(a, f)).toMatchObject({ reason: "capped" });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("counts each person apart", async () => {
    const a = await setup("call-people", { cap: 1 });
    const other = await makePerson(a.storeId, null);
    const f = fakeFetch();
    expect(await call(a, f)).toMatchObject({ ok: true });
    expect(await callAi(a.storeId, { userId: other.userId, name: "Al" }, request, { fetch: f as never })).toMatchObject({ ok: true });
    expect(await call(a, f)).toMatchObject({ reason: "capped" });
  });

  it("lets only one of several simultaneous calls through at a limit of 1", async () => {
    const a = await setup("call-race", { cap: 1 });
    const f = fakeFetch(async () => {
      await new Promise((r) => setTimeout(r, 50));
      return ok();
    });
    const results = await Promise.all(Array.from({ length: 20 }, () => call(a, f)));
    expect(f).toHaveBeenCalledTimes(1);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const rows = await rowsOf(a);
    expect(rows.filter((r) => r.outcome === "ok")).toHaveLength(1);
    expect(rows.filter((r) => r.outcome === "capped")).toHaveLength(19);
  });

  it("starts a new day at midnight in the store's zone, not UTC's", async () => {
    const a = await setup("call-day", { cap: 1 });
    await db.insert(storeSettings).values({ storeId: a.storeId, timezone: "America/Los_Angeles" }).onConflictDoNothing();
    const f = fakeFetch();
    // 23:30 Dec 1 in Los Angeles is 07:30 UTC Dec 2; 00:30 Dec 2 there is 08:30 UTC.
    expect(await call(a, f, new Date("2026-12-02T07:30:00Z"))).toMatchObject({ ok: true });
    expect(await call(a, f, new Date("2026-12-02T07:45:00Z"))).toMatchObject({ reason: "capped" });
    expect(await call(a, f, new Date("2026-12-02T08:30:00Z"))).toMatchObject({ ok: true });
    expect(await call(a, f, new Date("2026-12-02T20:00:00Z"))).toMatchObject({ reason: "capped" });
    expect(f).toHaveBeenCalledTimes(2);
  });
});
