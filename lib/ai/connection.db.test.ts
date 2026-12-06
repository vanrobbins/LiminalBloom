// The AI connection store against the dev database: sealing, the version compare-and-swap, the events and the key's only reader.

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { accessEvents, aiRequests, storeAiConnections } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { rotateStoreKey } from "@/lib/keys/rotate";
import { SEALED_COLUMNS } from "@/lib/keys/sealed";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { createStoreKey } from "@/lib/store-keys";

import { changeModel, readConnection, removeConnection, saveConnection, setDailyCap, type AiActor } from "./connection";
import { readStoredKey } from "./key";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const KEY = "sk-ant-api03-SECRETSECRETSECRET-wxyz";
const setup = async (label: string): Promise<AiActor> => {
  const storeId = await makeStore(label);
  await createStoreKey(storeId);
  const person = await makePerson(storeId, null);
  return { storeId, userId: person.userId, name: "Jo" };
};
const connect = (a: AiActor, over = {}) => saveConnection(a, { provider: "anthropic", key: KEY, model: "claude-sonnet-5-5", expectedVersion: 0, ...over });
const events = async (storeId: string) => (await db.select().from(accessEvents).where(eq(accessEvents.storeId, storeId))).filter((e) => e.event.startsWith("ai_"));
const sealedOf = async (storeId: string) => (await db.select({ k: storeAiConnections.sealedKey }).from(storeAiConnections).where(eq(storeAiConnections.storeId, storeId)))[0]?.k;

describe("saving", () => {
  it("seals the key, keeps only the last four readable, and logs ai_connected without the key", async () => {
    const a = await setup("ai-save");
    const result = await connect(a);
    expect(result).toMatchObject({ ok: true, connection: { provider: "anthropic", keyLast4: "wxyz", model: "claude-sonnet-5-5", dailyCap: null, connectedByName: "Jo", version: 1 } });
    expect(await sealedOf(a.storeId)).toMatch(/^k1\./);
    expect(JSON.stringify(result)).not.toContain("SECRET");
    expect(JSON.stringify(await readConnection(a.storeId))).not.toContain("SECRET");
    const log = await events(a.storeId);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ event: "ai_connected", actorName: "Jo", actorId: a.userId, detail: { provider: "anthropic", model: "claude-sonnet-5-5", last4: "wxyz" } });
    expect(JSON.stringify(log)).not.toContain("SECRET");
  });

  it("opens only through readStoredKey, which returns the key, model and limit", async () => {
    const a = await setup("ai-read");
    expect(await readStoredKey(a.storeId)).toEqual({ ok: false, reason: "none" });
    await connect(a);
    expect(await readStoredKey(a.storeId)).toEqual({ ok: true, provider: "anthropic", key: KEY, model: "claude-sonnet-5-5", dailyCap: null, version: 1 });
  });

  it("refuses a second first-save, and a replace on a stale version, writing and logging nothing", async () => {
    const a = await setup("ai-stale");
    await connect(a);
    expect(await connect(a, { key: "sk-ant-other-0000" })).toEqual({ ok: false, reason: "stale" });
    expect(await connect(a, { key: "sk-ant-other-0000", expectedVersion: 7 })).toEqual({ ok: false, reason: "stale" });
    expect((await readStoredKey(a.storeId)) as { key: string }).toMatchObject({ key: KEY });
    expect(await events(a.storeId)).toHaveLength(1);
  });

  it("replaces the key at the right version, bumps it, keeps the limit and logs ai_key_replaced", async () => {
    const a = await setup("ai-replace");
    await connect(a);
    await setDailyCap(a, 20, null, 1);
    const result = await connect(a, { key: "sk-ant-new-key-1234", model: "claude-opus-5-5", expectedVersion: 2 });
    expect(result).toMatchObject({ ok: true, connection: { keyLast4: "1234", model: "claude-opus-5-5", dailyCap: 20, version: 3 } });
    expect(await readStoredKey(a.storeId)).toMatchObject({ ok: true, key: "sk-ant-new-key-1234" });
    expect((await events(a.storeId)).map((e) => e.event).sort()).toEqual(["ai_cap_changed", "ai_connected", "ai_key_replaced"]);
  });
});

describe("model and limit", () => {
  it("changes the model and the limit with a version, logs from and to, and refuses a stale one", async () => {
    const a = await setup("ai-model");
    await connect(a);
    expect(await changeModel(a, "claude-opus-5-5", "claude-sonnet-5-5", 1)).toMatchObject({ ok: true, connection: { model: "claude-opus-5-5", version: 2 } });
    expect(await changeModel(a, "claude-haiku-5-5", "claude-opus-5-5", 1)).toEqual({ ok: false, reason: "stale" });
    expect(await setDailyCap(a, 5, null, 2)).toMatchObject({ ok: true, connection: { dailyCap: 5, version: 3 } });
    expect(await setDailyCap(a, null, 5, 3)).toMatchObject({ ok: true, connection: { dailyCap: null, version: 4 } });
    const log = await events(a.storeId);
    expect(log.find((e) => e.event === "ai_model_changed")?.detail).toEqual({ from: "claude-sonnet-5-5", to: "claude-opus-5-5" });
    expect(log.filter((e) => e.event === "ai_cap_changed").map((e) => e.detail)).toEqual(expect.arrayContaining([{ from: null, to: 5 }, { from: 5, to: null }]));
    expect(log).toHaveLength(4);
  });

  it("holds the limit to 1 to 500, and says not_connected with no connection", async () => {
    const a = await setup("ai-cap");
    expect(await setDailyCap(a, 5, null, 1)).toEqual({ ok: false, reason: "not_connected" });
    expect(await changeModel(a, "m", "n", 1)).toEqual({ ok: false, reason: "not_connected" });
    await connect(a);
    await expect(setDailyCap(a, 0, null, 1)).rejects.toThrow();
    expect((await readConnection(a.storeId))?.dailyCap).toBeNull();
    expect(await events(a.storeId)).toHaveLength(1);
  });
});

describe("removing", () => {
  it("deletes the row and its key, keeps the request log, and logs ai_disconnected", async () => {
    const a = await setup("ai-remove");
    await connect(a);
    await db.insert(aiRequests).values({ storeId: a.storeId, userId: a.userId, personName: "Jo", provider: "anthropic", model: "m", purpose: "auto_build" });
    expect(await removeConnection(a, 9)).toEqual({ ok: false, reason: "stale" });
    expect(await removeConnection(a, 1)).toEqual({ ok: true });
    expect(await sealedOf(a.storeId)).toBeUndefined();
    expect(await readConnection(a.storeId)).toBeNull();
    expect(await removeConnection(a, 1)).toEqual({ ok: false, reason: "not_connected" });
    expect(await db.select().from(aiRequests).where(eq(aiRequests.storeId, a.storeId))).toHaveLength(1);
    expect((await events(a.storeId)).map((e) => e.event).sort()).toEqual(["ai_connected", "ai_disconnected"]);
  });
});

describe("a key that cannot be opened", () => {
  it("reads as unreadable and logs the store, never the value", async () => {
    const a = await setup("ai-bad");
    await connect(a);
    await db.update(storeAiConnections).set({ sealedKey: "k9.AAAA-damaged" }).where(eq(storeAiConnections.storeId, a.storeId));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readStoredKey(a.storeId)).toEqual({ ok: false, reason: "unreadable" });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/SECRET|damaged/);
    log.mockRestore();
  });
});

describe("store key rotation", () => {
  it("is in the registry, re-seals the key onto the new version and still opens it", async () => {
    expect(SEALED_COLUMNS.map((c) => c.field)).toContain("sealedKey");
    const a = await setup("ai-rotate");
    await connect(a);
    expect(await sealedOf(a.storeId)).toMatch(/^k1\./);
    expect(await rotateStoreKey(a.storeId, { userId: a.userId, name: "Jo" }, 1)).toEqual({ ok: true, version: 2 });
    expect(await sealedOf(a.storeId)).toMatch(/^k2\./);
    expect(await readStoredKey(a.storeId)).toMatchObject({ ok: true, key: KEY });
    const row = await db.select({ v: storeAiConnections.version }).from(storeAiConnections).where(and(eq(storeAiConnections.storeId, a.storeId)));
    expect(row[0].v).toBe(1);
  });
});
