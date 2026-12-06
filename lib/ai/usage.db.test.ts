// The usage numbers and `aiStatusFor` against the dev database: week from Monday and month from the 1st in the store's zone,
// per-person sums and share, the capped line, stale pending rows as failed, and the person's own count today.

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { aiRequests } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { createStoreKey } from "@/lib/store-keys";

import { saveConnection, setDailyCap } from "./connection";
import { aiStatusFor } from "./status";
import { usageFor, usedToday } from "./usage";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});
afterEach(() => vi.unstubAllEnvs());

const ZONE = "America/Los_Angeles";
// Wed 2026-12-09 12:00 in Los Angeles. Its week starts Mon Dec 7 00:00 PST (08:00Z); its month starts Dec 1 00:00 PST (08:00Z).
const NOW = new Date("2026-12-09T20:00:00Z");

const add = (storeId: string, userId: string | null, at: string, over: Partial<typeof aiRequests.$inferInsert> = {}) =>
  db.insert(aiRequests).values({ storeId, userId, personName: "Jo", provider: "anthropic", model: "m", purpose: "auto_build", outcome: "ok", tokensIn: 100, tokensOut: 50, startedAt: new Date(at), finishedAt: new Date(at), ...over });

describe("usageFor", () => {
  it("counts the week from Monday and the month from the 1st in the store's zone, per person, with share and tokens", async () => {
    const storeId = await makeStore("use-windows");
    const jo = await makePerson(storeId, null);
    const al = await makePerson(storeId, null);
    await add(storeId, jo.userId, "2026-12-09T19:00:00Z"); // this week
    await add(storeId, jo.userId, "2026-12-07T08:00:00Z"); // Monday 00:00 PST: this week
    await add(storeId, jo.userId, "2026-12-07T07:59:00Z"); // Sunday 23:59 PST: last week, this month
    await add(storeId, jo.userId, "2026-12-01T08:00:00Z"); // 1st 00:00 PST: this month
    await add(storeId, jo.userId, "2026-12-01T07:59:00Z"); // Nov 30 PST: last month
    await add(storeId, al.userId, "2026-12-08T10:00:00Z", { personName: "Al" });
    const usage = await usageFor(storeId, ZONE, NOW);
    expect(usage).toMatchObject({ week: 3, month: 5, tokensMonth: 5 * 150, failedMonth: 0, cappedMonth: 0 });
    expect(usage.people.map((p) => [p.name, p.week, p.month, p.tokensMonth, p.share])).toEqual([["Jo", 2, 4, 600, 80], ["Al", 1, 1, 150, 20]]);
  });

  it("keeps capped rows out of the counts and reports them apart, and reads stale pending and failed rows as failed", async () => {
    const storeId = await makeStore("use-capped");
    const jo = await makePerson(storeId, null);
    await add(storeId, jo.userId, "2026-12-09T19:00:00Z");
    await add(storeId, jo.userId, "2026-12-09T19:01:00Z", { outcome: "capped", tokensIn: 0, tokensOut: 0 });
    await add(storeId, jo.userId, "2026-12-09T19:02:00Z", { outcome: "capped", tokensIn: 0, tokensOut: 0 });
    await add(storeId, jo.userId, "2026-12-09T19:03:00Z", { outcome: "key_rejected", tokensIn: 0, tokensOut: 0 });
    await add(storeId, jo.userId, "2026-12-09T19:30:00Z", { outcome: "pending", finishedAt: null, tokensIn: 0, tokensOut: 0 }); // 30 min old
    await add(storeId, jo.userId, "2026-12-09T19:55:00Z", { outcome: "pending", finishedAt: null, tokensIn: 0, tokensOut: 0 }); // 5 min old
    const usage = await usageFor(storeId, ZONE, NOW);
    expect(usage).toMatchObject({ week: 4, month: 4, cappedMonth: 2, failedMonth: 2 });
  });

  it("names a person whose account is gone, and is empty for a store with no rows", async () => {
    const storeId = await makeStore("use-former");
    await add(storeId, null, "2026-12-09T19:00:00Z");
    expect((await usageFor(storeId, ZONE, NOW)).people[0]).toMatchObject({ userId: null, name: "Former person", month: 1, share: 100 });
    const empty = await makeStore("use-empty");
    expect(await usageFor(empty, ZONE, NOW)).toEqual({ week: 0, month: 0, tokensMonth: 0, failedMonth: 0, cappedMonth: 0, cappedWeek: 0, people: [] });
  });

  it("shows each store only its own rows", async () => {
    const a = await makeStore("use-iso-a");
    const b = await makeStore("use-iso-b");
    const p = await makePerson(a, null);
    await add(a, p.userId, "2026-12-09T19:00:00Z");
    expect((await usageFor(b, ZONE, NOW)).month).toBe(0);
  });
});

describe("usedToday and aiStatusFor", () => {
  it("counts the person's own non-capped requests in the store's day", async () => {
    const storeId = await makeStore("use-today");
    const jo = await makePerson(storeId, null);
    const al = await makePerson(storeId, null);
    await add(storeId, jo.userId, "2026-12-09T08:00:00Z"); // 00:00 PST today
    await add(storeId, jo.userId, "2026-12-09T07:59:00Z"); // yesterday
    await add(storeId, jo.userId, "2026-12-09T19:00:00Z", { outcome: "capped" });
    await add(storeId, al.userId, "2026-12-09T19:00:00Z");
    expect(await usedToday(storeId, jo.userId, ZONE, NOW)).toBe(1);
  });

  it("is off, not_connected, ready, then capped, with canConnect from the switch", async () => {
    const storeId = await makeStore("use-status");
    await createStoreKey(storeId);
    const jo = await makePerson(storeId, null);
    const member = (switches: string[]) => ({ switches: switches as never, activeStoreId: storeId, user: { id: jo.userId } });
    expect(await aiStatusFor(member(["view"]), NOW)).toEqual({ state: "off", canConnect: false, usedToday: 0, dailyCap: null, model: null });
    vi.stubEnv("AI_ENABLED", "1");
    expect(await aiStatusFor(member(["view", "ai.connect"]), NOW)).toEqual({ state: "not_connected", canConnect: true, usedToday: 0, dailyCap: null, model: null });
    const actor = { storeId, userId: jo.userId, name: "Jo" };
    await saveConnection(actor, { provider: "anthropic", key: "sk-ant-api03-SECRETSECRET-wxyz", model: "claude-sonnet-5-5", expectedVersion: 0 });
    await setDailyCap(actor, 1, null, 1);
    expect(await aiStatusFor(member(["view"]), NOW)).toEqual({ state: "ready", canConnect: false, usedToday: 0, dailyCap: 1, model: "claude-sonnet-5-5" });
    await add(storeId, jo.userId, "2026-12-09T19:00:00Z");
    expect(await aiStatusFor(member(["view"]), NOW)).toMatchObject({ state: "capped", usedToday: 1, dailyCap: 1 });
    expect(JSON.stringify(await aiStatusFor(member(["view"]), NOW))).not.toContain("SECRET");
  });
});
