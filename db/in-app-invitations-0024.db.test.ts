// Migration 0024 against the dev database: in-app invitations. The invitee column, the 'declined'
// status and account_settings. What is tested is Postgres doing the work, so a mock would only test the mock.

import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { invitation, user } from "@/db/auth-schema";
import { accountSettings, companyInvitations } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { makeCompany, dropCompanies } from "@/lib/companies/test-companies";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

describe("invitation.invitee_id", () => {
  it("is nullable, and is set to null when the invitee's account goes, keeping the invitation", async () => {
    const { store } = await makeStoreWithRoles("in-app-store");
    const inviter = await makePerson(store, null);
    const invitee = await makePerson(store, null);
    const id = randomUUID();
    await db.insert(invitation).values({
      id,
      organizationId: store,
      email: `${id}@example.com`,
      expiresAt: new Date(Date.now() + 48 * 3_600_000),
      inviterId: inviter.userId,
    });
    const [before] = await db.select({ inviteeId: invitation.inviteeId }).from(invitation).where(eq(invitation.id, id));
    expect(before.inviteeId).toBeNull();

    await db.update(invitation).set({ inviteeId: invitee.userId }).where(eq(invitation.id, id));
    await db.delete(user).where(eq(user.id, invitee.userId));

    const [after] = await db.select({ inviteeId: invitation.inviteeId }).from(invitation).where(eq(invitation.id, id));
    expect(after).toBeDefined();
    expect(after.inviteeId).toBeNull();
  });
});

describe("company_invitations.invitee_id", () => {
  it("is set to null when the invitee's account goes, keeping the invitation", async () => {
    const { id: companyId, ownerId } = await makeCompany("in-app-co");
    const invitee = await makePerson((await makeStoreWithRoles("in-app-co-store")).store, null);
    const inviteId = randomUUID();
    await db.insert(companyInvitations).values({
      id: inviteId,
      companyId,
      email: `${inviteId}@example.com`,
      role: "corporate_admin",
      inviterId: ownerId,
      expiresAt: new Date(Date.now() + 48 * 3_600_000),
      inviteeId: invitee.userId,
    });

    await db.delete(user).where(eq(user.id, invitee.userId));

    const [after] = await db.select({ inviteeId: companyInvitations.inviteeId }).from(companyInvitations).where(eq(companyInvitations.id, inviteId));
    expect(after).toBeDefined();
    expect(after.inviteeId).toBeNull();
  });
});

describe("company_invitation_status 'declined'", () => {
  it("is a valid status, set on an invitation by update", async () => {
    const { id: companyId, ownerId } = await makeCompany("in-app-declined");
    const inviteId = randomUUID();
    await db.insert(companyInvitations).values({
      id: inviteId,
      companyId,
      email: `${inviteId}@example.com`,
      role: "corporate_admin",
      inviterId: ownerId,
      expiresAt: new Date(Date.now() + 48 * 3_600_000),
    });
    await db.update(companyInvitations).set({ status: "declined" }).where(eq(companyInvitations.id, inviteId));
    const [row] = await db.select({ status: companyInvitations.status }).from(companyInvitations).where(eq(companyInvitations.id, inviteId));
    expect(row.status).toBe("declined");
  });
});

describe("account_settings", () => {
  it("defaults in_app_invitations to true, and is deleted with its user", async () => {
    const { store } = await makeStoreWithRoles("in-app-settings");
    const person = await makePerson(store, null);
    await db.insert(accountSettings).values({ userId: person.userId });
    const [row] = await db.select().from(accountSettings).where(eq(accountSettings.userId, person.userId));
    expect(row.inAppInvitations).toBe(true);

    await db.delete(user).where(eq(user.id, person.userId));
    expect(await db.select().from(accountSettings).where(eq(accountSettings.userId, person.userId))).toHaveLength(0);
  });

  it("has row-level security on, and app_store_user has no grant on it", async () => {
    const store = await makeStore("in-app-rls");
    expect(await dbRefusal(withStore(store, [db.select().from(accountSettings)]))).toMatch(/permission denied for table account_settings/);
    const rls = await db.execute(sql`select relrowsecurity as on from pg_class where relname = 'account_settings'`);
    expect((rls.rows as { on: boolean }[])[0].on).toBe(true);
    const grant = await db.execute(sql`select has_table_privilege('app_store_user', 'account_settings', 'select') as ok`);
    expect((grant.rows as { ok: boolean }[])[0].ok).toBe(false);
  });
});
