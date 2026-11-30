// Own status and last seen against the dev database (migration 0025). Postgres does the work, so no mock.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { accountSettings } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";

import { ownStatusInput, readLastSeen, readOwnStatus, writeOwnStatus } from "./status";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

async function person(label: string) {
  const { store } = await makeStoreWithRoles(label);
  return makePerson(store, null);
}

describe("own status", () => {
  it("reads online with no text when there is no row", async () => {
    const p = await person("status-default");
    expect(await readOwnStatus(p.userId)).toEqual({ status: "online", statusText: null });
  });

  it("writes then reads back, and a second write replaces the first", async () => {
    const p = await person("status-write");
    const savedAt = await writeOwnStatus(p.userId, { status: "dnd", statusText: "in a meeting" });
    expect(await readOwnStatus(p.userId)).toEqual({ status: "dnd", statusText: "in a meeting", statusAt: savedAt });
    await writeOwnStatus(p.userId, { status: "away", statusText: null });
    expect(await readOwnStatus(p.userId)).toEqual({ status: "away", statusText: null, statusAt: expect.any(Number) });
  });
});

describe("ownStatusInput", () => {
  it("trims the text, empties blank to null and strips control characters", () => {
    expect(ownStatusInput.parse({ status: "online", statusText: "  hi  " }).statusText).toBe("hi");
    expect(ownStatusInput.parse({ status: "online", statusText: "   " }).statusText).toBeNull();
    expect(ownStatusInput.parse({ status: "online" }).statusText).toBeNull();
    expect(ownStatusInput.parse({ status: "online", statusText: "a\u0007b\nc" }).statusText).toBe("a b c");
  });

  it("accepts 60 characters and refuses 61", () => {
    expect(ownStatusInput.safeParse({ status: "online", statusText: "x".repeat(60) }).success).toBe(true);
    expect(ownStatusInput.safeParse({ status: "online", statusText: "x".repeat(61) }).success).toBe(false);
  });

  it("refuses a status outside online, away and dnd", () => {
    expect(ownStatusInput.safeParse({ status: "busy", statusText: null }).success).toBe(false);
  });
});

describe("readLastSeen", () => {
  it("returns only people who have a last seen time", async () => {
    const seen = await person("lastseen-a");
    const never = await person("lastseen-b");
    const noRow = await person("lastseen-c");
    const at = new Date("2026-11-29T08:00:00.000Z");
    await db.insert(accountSettings).values({ userId: seen.userId, lastSeenAt: at });
    await db.insert(accountSettings).values({ userId: never.userId });
    const map = await readLastSeen([seen.userId, never.userId, noRow.userId]);
    expect([...map.keys()]).toEqual([seen.userId]);
    expect(map.get(seen.userId)?.getTime()).toBe(at.getTime());
    const [row] = await db.select().from(accountSettings).where(eq(accountSettings.userId, never.userId));
    expect(row.lastSeenAt).toBeNull();
  });

  it("returns an empty map for no ids", async () => {
    expect((await readLastSeen([])).size).toBe(0);
  });
});
