// attachInvitations against the dev database (0.8.4 spec 4.3): only a pending, unexpired, unattached invitation to the
// account's own confirmed address is attached; everything else is left alone.

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { invitation, user } from "@/db/auth-schema";
import { companyInvitations } from "@/db/schema";
import { dropPeople, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropCompanies, emailOf, makeBareAccount, makeCompany } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { attachInvitations } from "./attach";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const hour = 3_600_000;

/** An account, confirmed or not, and its address. */
async function account(label: string, confirmed: boolean) {
  const id = await makeBareAccount(label);
  await db.update(user).set({ emailVerified: confirmed }).where(eq(user.id, id));
  return { id, email: await emailOf(id) };
}

type Over = { email?: string; status?: "pending" | "accepted" | "rejected"; expires?: number; inviteeId?: string };

async function storeRow(storeId: string, inviterId: string, roleId: string, to: string, o: Over = {}) {
  const id = randomUUID();
  await db.insert(invitation).values({ id, organizationId: storeId, email: o.email ?? to, roleId, status: o.status ?? "pending", expiresAt: new Date(Date.now() + (o.expires ?? 48 * hour)), inviterId, inviteeId: o.inviteeId ?? null });
  return id;
}

async function companyRow(companyId: string, inviterId: string, to: string, o: Omit<Over, "status"> & { status?: "pending" | "accepted" | "declined" } = {}) {
  const id = randomUUID();
  await db.insert(companyInvitations).values({ id, companyId, email: o.email ?? to, role: "corporate_admin", inviterId, status: o.status ?? "pending", expiresAt: new Date(Date.now() + (o.expires ?? 48 * hour)), inviteeId: o.inviteeId ?? null });
  return id;
}

const storeInvitee = async (id: string) => (await db.select({ v: invitation.inviteeId }).from(invitation).where(eq(invitation.id, id)))[0].v;
const companyInvitee = async (id: string) => (await db.select({ v: companyInvitations.inviteeId }).from(companyInvitations).where(eq(companyInvitations.id, id)))[0].v;

describe("attachInvitations", { timeout: 60_000 }, () => {
  it("attaches a waiting store and company invitation to the confirmed account, whatever the case of the address", async () => {
    const me = await account("at-ok", true);
    const owner = await makeBareAccount("at-ok-owner");
    const s = await makeStoreWithRoles("at-ok");
    const c = await makeCompany("at-ok", owner);
    const store = await storeRow(s.store, owner, s.roles.vm_worker, me.email.toUpperCase());
    const company = await companyRow(c.id, owner, me.email.toUpperCase());
    await attachInvitations({ id: me.id, email: me.email });
    expect(await storeInvitee(store)).toBe(me.id);
    expect(await companyInvitee(company)).toBe(me.id);
  });

  it("leaves expired, accepted, declined and already-attached invitations alone", async () => {
    const me = await account("at-skip", true);
    const other = await makeBareAccount("at-skip-other");
    const s = await makeStoreWithRoles("at-skip");
    const c = await makeCompany("at-skip", other);
    const roles = s.roles.vm_worker;
    // One pending row per address per store (0041): the expired one (still pending) and the taken one live in other stores.
    const sExpired = await makeStoreWithRoles("at-skip-exp");
    const sTaken = await makeStoreWithRoles("at-skip-taken");
    const stores = {
      expired: await storeRow(sExpired.store, other, sExpired.roles.vm_worker, me.email, { expires: -hour }),
      accepted: await storeRow(s.store, other, roles, me.email, { status: "accepted" }),
      declined: await storeRow(s.store, other, roles, me.email, { status: "rejected" }),
    };
    const taken = await storeRow(sTaken.store, other, sTaken.roles.vm_worker, me.email, { inviteeId: other });
    const cos = {
      expired: await companyRow(c.id, other, me.email, { expires: -hour }),
      accepted: await companyRow(c.id, other, me.email, { status: "accepted" }),
      declined: await companyRow(c.id, other, me.email, { status: "declined" }),
    };
    const takenCo = await companyRow((await makeCompany("at-skip2")).id, other, me.email, { inviteeId: other });
    await attachInvitations({ id: me.id, email: me.email });
    for (const id of Object.values(stores)) expect(await storeInvitee(id)).toBeNull();
    for (const id of Object.values(cos)) expect(await companyInvitee(id)).toBeNull();
    expect(await storeInvitee(taken)).toBe(other);
    expect(await companyInvitee(takenCo)).toBe(other);
  });

  it("attaches nothing while the account's email is not confirmed", async () => {
    const me = await account("at-unconfirmed", false);
    const owner = await makeBareAccount("at-unconfirmed-owner");
    const s = await makeStoreWithRoles("at-unconfirmed");
    const c = await makeCompany("at-unconfirmed", owner);
    const store = await storeRow(s.store, owner, s.roles.vm_worker, me.email);
    const company = await companyRow(c.id, owner, me.email);
    await attachInvitations({ id: me.id, email: me.email });
    expect(await storeInvitee(store)).toBeNull();
    expect(await companyInvitee(company)).toBeNull();
  });

  it("leaves a look-alike address alone, and a forged address argument attaches nothing of someone else's", async () => {
    const me = await account("at-look", true);
    const victim = await account("at-look-victim", true);
    const owner = await makeBareAccount("at-look-owner");
    const s = await makeStoreWithRoles("at-look");
    const c = await makeCompany("at-look", owner);
    const [local, domain] = me.email.split("@");
    const lookalikes = [`${local}+x@${domain}`, `${local}@${domain}.evil`, `x${local}@${domain}`];
    const stores = await Promise.all(lookalikes.map((e) => storeRow(s.store, owner, s.roles.vm_worker, e)));
    const company = await companyRow(c.id, owner, lookalikes[0]);
    const theirs = await storeRow(s.store, owner, s.roles.vm_worker, victim.email);
    await attachInvitations({ id: me.id, email: victim.email });
    for (const id of stores) expect(await storeInvitee(id)).toBeNull();
    expect(await companyInvitee(company)).toBeNull();
    expect(await storeInvitee(theirs)).toBeNull();
  });
});
