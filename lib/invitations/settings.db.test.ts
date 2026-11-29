// The in-app invitation switch against the dev database (0.7.2a): default on, per person, and out of the store role's reach.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { accountSettings } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores } from "@/lib/products/test-stores";

import { inAppInvitationsOn, setInAppInvitations } from "./settings";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

describe("in-app invitations setting", () => {
  it("is on with no row, turns off and on again, and leaves another person alone", async () => {
    const { store } = await makeStoreWithRoles("settings");
    const a = (await makePerson(store, null)).userId;
    const b = (await makePerson(store, null)).userId;
    expect(await inAppInvitationsOn(a)).toBe(true);
    await setInAppInvitations(a, false);
    expect(await inAppInvitationsOn(a)).toBe(false);
    expect(await inAppInvitationsOn(b)).toBe(true);
    await setInAppInvitations(a, true);
    expect(await inAppInvitationsOn(a)).toBe(true);
    expect(await db.select().from(accountSettings).where(eq(accountSettings.userId, a))).toHaveLength(1);
  });

  it("cannot be read by the store role", async () => {
    const { store } = await makeStoreWithRoles("settings-rls");
    expect(await dbRefusal(withStore(store, [db.select().from(accountSettings)]))).toMatch(/permission denied for table account_settings/);
  });
});
