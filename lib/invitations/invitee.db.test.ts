// inviteeIdSql with and without the confirmed-email rule (0.8.4 spec 4.3), and the /welcome names-only list on the same rule.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { pendingInvitationsFor } from "@/lib/access/invitation-look";
import { createInvitation } from "@/lib/access/invite";
import { actorIn } from "@/lib/access/people-test";
import { dropPeople, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropCompanies, emailOf, makeBareAccount } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { inviteeIdSql } from "./invitee";
import { sql } from "drizzle-orm";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

async function lookup(email: string, verifiedOnly: boolean) {
  const { rows } = await db.execute<{ id: string | null }>(sql`select ${inviteeIdSql(email, { verifiedOnly })} as id`);
  return rows[0].id;
}

describe("inviteeIdSql and the waiting list", { timeout: 60_000 }, () => {
  it("finds an unconfirmed account only when the rule is off", async () => {
    const id = await makeBareAccount("iv-unconfirmed");
    const email = await emailOf(id);
    expect(await lookup(email, false)).toBe(id);
    expect(await lookup(email, true)).toBeNull();
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, id));
    expect(await lookup(email, true)).toBe(id);
  });

  it("names waiting invitations to a confirmed account only, when the rule is on", async () => {
    const me = await makeBareAccount("iv-welcome");
    const email = await emailOf(me);
    const s = await makeStoreWithRoles("iv-welcome");
    const out = await createInvitation(s.store, await actorIn(s, "store_manager"), email, s.roles.vm_worker);
    expect(out.status).toBe("created");
    const viewer = { id: me, email };
    expect(await pendingInvitationsFor(viewer, { verifiedOnly: false })).toHaveLength(1);
    expect(await pendingInvitationsFor(viewer, { verifiedOnly: true })).toEqual([]);
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, me));
    expect(await pendingInvitationsFor(viewer, { verifiedOnly: true })).toHaveLength(1);
  });
});
