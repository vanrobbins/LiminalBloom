// touchLastSeen against the dev database: one statement, moves only when empty or over 5 minutes old.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { accountSettings } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";

import { touchLastSeen } from "./last-seen";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const seenOf = async (userId: string) => {
  const [row] = await db.select({ at: accountSettings.lastSeenAt }).from(accountSettings).where(eq(accountSettings.userId, userId));
  return row?.at ?? null;
};

describe("touchLastSeen", () => {
  it("sets it on the first call, even with no settings row yet", async () => {
    const { store } = await makeStoreWithRoles("lastseen-first");
    const person = await makePerson(store, null);
    expect(await seenOf(person.userId)).toBeNull();
    await touchLastSeen(person.userId);
    expect(Math.abs(Date.now() - (await seenOf(person.userId))!.getTime())).toBeLessThan(60_000);
  });

  it("leaves a value under 5 minutes old alone", async () => {
    const { store } = await makeStoreWithRoles("lastseen-recent");
    const person = await makePerson(store, null);
    const recent = new Date(Date.now() - 2 * 60_000);
    await db.insert(accountSettings).values({ userId: person.userId, lastSeenAt: recent });
    await touchLastSeen(person.userId);
    expect((await seenOf(person.userId))!.getTime()).toBe(recent.getTime());
  });

  it("moves a value 6 minutes old forward", async () => {
    const { store } = await makeStoreWithRoles("lastseen-old");
    const person = await makePerson(store, null);
    const old = new Date(Date.now() - 6 * 60_000);
    await db.insert(accountSettings).values({ userId: person.userId, lastSeenAt: old });
    await touchLastSeen(person.userId);
    expect((await seenOf(person.userId))!.getTime()).toBeGreaterThan(old.getTime() + 5 * 60_000);
  });
});
