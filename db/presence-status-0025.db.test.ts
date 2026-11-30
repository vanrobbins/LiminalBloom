// Migration 0025 against the dev database: presence status on account_settings. The status default,
// the two check constraints and last_seen_at. What is tested is Postgres doing the work, so a mock would only test the mock.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { accountSettings } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dbRefusal } from "@/lib/db/test-errors";
import { dropStores } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

describe("account_settings presence columns", () => {
  it("defaults status to 'online', and status_text and last_seen_at to null", async () => {
    const { store } = await makeStoreWithRoles("presence-defaults");
    const person = await makePerson(store, null);
    await db.insert(accountSettings).values({ userId: person.userId });
    const [row] = await db.select().from(accountSettings).where(eq(accountSettings.userId, person.userId));
    expect(row.status).toBe("online");
    expect(row.statusText).toBeNull();
    expect(row.lastSeenAt).toBeNull();
  });

  it("refuses a status outside online, away and dnd", async () => {
    const { store } = await makeStoreWithRoles("presence-status");
    const person = await makePerson(store, null);
    const refusal = await dbRefusal(db.insert(accountSettings).values({ userId: person.userId, status: "busy" }));
    expect(refusal).toMatch(/account_settings_status/);
  });

  it("refuses a status_text of 61 characters and accepts one of 60", async () => {
    const { store } = await makeStoreWithRoles("presence-text");
    const tooLong = await makePerson(store, null);
    const refusal = await dbRefusal(
      db.insert(accountSettings).values({ userId: tooLong.userId, statusText: "x".repeat(61) }),
    );
    expect(refusal).toMatch(/account_settings_status_text_length/);

    const fits = await makePerson(store, null);
    await db.insert(accountSettings).values({ userId: fits.userId, statusText: "x".repeat(60) });
    const [row] = await db.select({ statusText: accountSettings.statusText }).from(accountSettings).where(eq(accountSettings.userId, fits.userId));
    expect(row.statusText).toHaveLength(60);
  });

  it("stores last_seen_at as a timestamptz that reads back as the same instant", async () => {
    const { store } = await makeStoreWithRoles("presence-lastseen");
    const person = await makePerson(store, null);
    const seen = new Date("2026-11-29T12:34:56.789Z");
    await db.insert(accountSettings).values({ userId: person.userId, lastSeenAt: seen });
    const [row] = await db.select({ lastSeenAt: accountSettings.lastSeenAt }).from(accountSettings).where(eq(accountSettings.userId, person.userId));
    expect(row.lastSeenAt).toBeInstanceOf(Date);
    expect(row.lastSeenAt?.getTime()).toBe(seen.getTime());
  });
});
