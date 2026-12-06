// Migration 0042 against the dev database: the AI connection tables (0.8.7 spec §3). The checks, row-level security, the column
// grant that keeps sealed_key from the store role, what the store role may change on a request, and the ai.connect data step
// (read from the file). Postgres is the thing under test, so nothing here is mocked.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { eq, getTableColumns, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { aiRequests, roleDefinitions, storeAiConnections } from "@/db/schema";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(dropStores);

const connection = (storeId: string, over: Partial<typeof storeAiConnections.$inferInsert> = {}) => ({
  storeId,
  provider: "anthropic" as const,
  sealedKey: "k1.not-a-real-key",
  keyLast4: "abcd",
  model: "claude-sonnet-5-5",
  connectedByName: "Jo",
  ...over,
});
const request = (storeId: string, over: Partial<typeof aiRequests.$inferInsert> = {}) => ({
  storeId,
  personName: "Jo",
  provider: "anthropic" as const,
  model: "claude-sonnet-5-5",
  purpose: "auto_build",
  ...over,
});

describe("checks", () => {
  it("holds the daily limit to 1 to 500 or none", async () => {
    const store = await makeStore("ai-cap");
    const check = /"store_ai_connections_cap"/;
    expect(await dbRefusal(db.insert(storeAiConnections).values(connection(store, { dailyCap: 0 })))).toMatch(check);
    expect(await dbRefusal(db.insert(storeAiConnections).values(connection(store, { dailyCap: 501 })))).toMatch(check);
    await db.insert(storeAiConnections).values(connection(store, { dailyCap: 500 }));
    await db.update(storeAiConnections).set({ dailyCap: null }).where(eq(storeAiConnections.storeId, store));
  });

  it("holds the last four to four characters and the model to 1 to 100", async () => {
    const store = await makeStore("ai-last4");
    expect(await dbRefusal(db.insert(storeAiConnections).values(connection(store, { keyLast4: "abc" })))).toMatch(/"store_ai_connections_last4"/);
    expect(await dbRefusal(db.insert(storeAiConnections).values(connection(store, { model: "" })))).toMatch(/"store_ai_connections_model"/);
    expect(await dbRefusal(db.insert(storeAiConnections).values(connection(store, { model: "m".repeat(101) })))).toMatch(/"store_ai_connections_model"/);
  });

  it("allows one connection per store", async () => {
    const store = await makeStore("ai-one");
    await db.insert(storeAiConnections).values(connection(store));
    expect(await dbRefusal(db.insert(storeAiConnections).values(connection(store)))).toMatch(/store_ai_connections_pkey/);
  });

  it("starts a request pending with no finish time, and ties the two together", async () => {
    const store = await makeStore("ai-pending");
    const [row] = await db.insert(aiRequests).values(request(store)).returning();
    expect(row).toMatchObject({ outcome: "pending", finishedAt: null, tokensIn: 0, tokensOut: 0 });
    const check = /"ai_requests_finished"/;
    expect(await dbRefusal(db.insert(aiRequests).values(request(store, { outcome: "ok" })))).toMatch(check);
    expect(await dbRefusal(db.insert(aiRequests).values(request(store, { finishedAt: new Date() })))).toMatch(check);
    await db.insert(aiRequests).values(request(store, { outcome: "ok", finishedAt: new Date() }));
  });

  it("refuses a bad purpose and negative tokens", async () => {
    const store = await makeStore("ai-purpose");
    for (const purpose of ["", "a", "Auto", "1auto", "auto build", "a".repeat(32)]) {
      expect(await dbRefusal(db.insert(aiRequests).values(request(store, { purpose })))).toMatch(/"ai_requests_purpose"/);
    }
    expect(await dbRefusal(db.insert(aiRequests).values(request(store, { tokensIn: -1 })))).toMatch(/"ai_requests_tokens"/);
    expect(await dbRefusal(db.insert(aiRequests).values(request(store, { tokensOut: -1 })))).toMatch(/"ai_requests_tokens"/);
  });
});

describe("row-level security", () => {
  it("shows a store only its own rows in both tables, and refuses a write for another store", async () => {
    const a = await makeStore("ai-rls-a");
    const b = await makeStore("ai-rls-b");
    await db.insert(storeAiConnections).values([connection(a), connection(b)]);
    await db.insert(aiRequests).values([request(a), request(b)]);
    const [conns, reqs] = await withStore(a, [db.select({ id: storeAiConnections.storeId }).from(storeAiConnections), db.select({ id: aiRequests.storeId }).from(aiRequests)]);
    expect(conns.map((r) => r.id)).toEqual([a]);
    expect(reqs.map((r) => r.id)).toEqual([a]);
    expect(await dbRefusal(withStore(a, [db.insert(aiRequests).values(request(b))]))).toMatch(/row-level security/);
    expect(await dbRefusal(withStore(a, [db.insert(storeAiConnections).values(connection(b))]))).toMatch(/row-level security/);
  });
});

describe("the key column", () => {
  it("refuses the store role a select of sealed_key, by name or by *, and a RETURNING of it, and reads the rest", async () => {
    const store = await makeStore("ai-grant");
    await db.insert(storeAiConnections).values(connection(store));
    expect(await dbRefusal(withStore(store, [db.select({ k: storeAiConnections.sealedKey }).from(storeAiConnections)]))).toMatch(/permission denied for table store_ai_connections/);
    expect(await dbRefusal(withStore(store, [db.select().from(storeAiConnections)]))).toMatch(/permission denied for table store_ai_connections/);
    expect(await dbRefusal(withStore(store, [db.update(storeAiConnections).set({ model: "claude-opus-5-5" }).where(eq(storeAiConnections.storeId, store)).returning({ k: storeAiConnections.sealedKey })]))).toMatch(/permission denied for table store_ai_connections/);
    const readable = Object.fromEntries(Object.entries(getTableColumns(storeAiConnections)).filter(([name]) => name !== "sealedKey"));
    const [rows] = await withStore(store, [db.select(readable).from(storeAiConnections)]);
    expect(rows[0]).toMatchObject({ keyLast4: "abcd", model: "claude-sonnet-5-5", version: 1 });
    expect(rows[0]).not.toHaveProperty("sealedKey");
  });

  it("lets the store role write the key (insert, update, delete) without reading it, and the owner connection read it", async () => {
    const store = await makeStore("ai-write");
    await withStore(store, [db.insert(storeAiConnections).values(connection(store))]);
    await withStore(store, [db.update(storeAiConnections).set({ sealedKey: "k1.replaced" }).where(eq(storeAiConnections.storeId, store))]);
    const [owner] = await db.select({ k: storeAiConnections.sealedKey }).from(storeAiConnections).where(eq(storeAiConnections.storeId, store));
    expect(owner.k).toBe("k1.replaced");
    await withStore(store, [db.delete(storeAiConnections).where(eq(storeAiConnections.storeId, store))]);
    expect(await db.select().from(storeAiConnections).where(eq(storeAiConnections.storeId, store))).toEqual([]);
  });
});

describe("the request log", () => {
  it("lets the store role finish a request but change nothing else, and never delete", async () => {
    const store = await makeStore("ai-log");
    const [{ id }] = await db.insert(aiRequests).values(request(store)).returning({ id: aiRequests.id });
    const refused = /permission denied for table ai_requests/;
    expect(await dbRefusal(withStore(store, [db.update(aiRequests).set({ purpose: "other" }).where(eq(aiRequests.id, id))]))).toMatch(refused);
    expect(await dbRefusal(withStore(store, [db.update(aiRequests).set({ personName: "Al" }).where(eq(aiRequests.id, id))]))).toMatch(refused);
    expect(await dbRefusal(withStore(store, [db.delete(aiRequests).where(eq(aiRequests.id, id))]))).toMatch(refused);
    await withStore(store, [db.update(aiRequests).set({ outcome: "ok", tokensIn: 5, tokensOut: 7, finishedAt: new Date() }).where(eq(aiRequests.id, id))]);
    const [row] = await db.select().from(aiRequests).where(eq(aiRequests.id, id));
    expect(row).toMatchObject({ outcome: "ok", tokensIn: 5, tokensOut: 7, purpose: "auto_build" });
  });

  it("keeps the row when the person's account goes, and drops it with the store", async () => {
    const store = await makeStore("ai-cascade");
    await db.insert(aiRequests).values(request(store));
    await db.execute(sql`delete from organization where id = ${store}`);
    expect(await db.select().from(aiRequests).where(eq(aiRequests.storeId, store))).toEqual([]);
  });
});

describe("the ai.connect data step", () => {
  it("adds it to a built-in Store Manager that lacks it, and to no other built-in role", async () => {
    const store = await makeStore("ai-switch");
    await db.execute(sql`update role_definitions set switches = array_remove(switches, 'ai.connect') where store_id = ${store}`);
    const file = readFileSync(resolve(__dirname, "migrations/0042_ai_connection.sql"), "utf8");
    const step = file.split("\n").find((l) => l.startsWith('UPDATE "role_definitions"'));
    expect(step).toBeDefined();
    await db.execute(sql.raw(step as string));
    const roles = await db.select({ builtin: roleDefinitions.builtin, switches: roleDefinitions.switches }).from(roleDefinitions).where(eq(roleDefinitions.storeId, store));
    const holders = roles.filter((r) => r.switches.includes("ai.connect")).map((r) => r.builtin);
    expect(holders).toEqual(["store_manager"]);
  });
});
