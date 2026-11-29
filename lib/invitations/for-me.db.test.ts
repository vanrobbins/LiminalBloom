// invitationsForMe against the dev database (0.7.2a): what is listed for a person is exactly what they could accept
// (the looks say "ready"), sent to the account that had their email at send, and nothing else.

import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { invitation, member, user } from "@/db/auth-schema";
import { companies, companyInvitations, storeSuspensions } from "@/db/schema";
import { lookInvitation } from "@/lib/access/invitation-look";
import { createInvitation } from "@/lib/access/invite";
import { actorIn } from "@/lib/access/people-test";
import { dropPeople, makeInvitation, makeStoreWithRoles } from "@/lib/access/test-roles";
import { createCompanyInvitation } from "@/lib/companies/invite";
import { dropCompanies, emailOf, makeBareAccount, makeCompany } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { invitationsForMe } from "./for-me";
import { setInAppInvitations } from "./settings";

const filler: string[] = [];
afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
  if (filler.length) await db.delete(user).where(inArray(user.id, filler.splice(0)));
});

const viewerOf = async (id: string) => ({ id, email: await emailOf(id) });
const idsFor = async (id: string) => (await invitationsForMe(await viewerOf(id))).map((i) => i.id);
const past = () => new Date(Date.now() - 1000);

/** A store invitation to `to`'s address, from a store manager, made through the real create. */
async function storeInvite(label: string, to: string) {
  const s = await makeStoreWithRoles(label);
  const inviter = await actorIn(s, "store_manager");
  const out = await createInvitation(s.store, inviter, await emailOf(to), s.roles.vm_worker);
  if (out.status !== "created") throw new Error(`not created: ${out.status}`);
  return { s, inviter, id: out.id };
}

async function companyInvite(label: string, to: string) {
  const c = await makeCompany(label);
  const out = await createCompanyInvitation(c.id, { userId: c.ownerId, name: "Owner", role: "owner" }, await emailOf(to), "corporate_admin", null);
  if (out.status !== "created") throw new Error(`not created: ${out.status}`);
  return { c, id: out.id };
}

const join = (storeId: string, userId: string, roleId: string) => db.insert(member).values({ id: randomUUID(), organizationId: storeId, userId, role: "member", roleId, createdAt: new Date() });

describe("invitationsForMe", { timeout: 90_000 }, () => {
  it("looks past more than 20 newer invitations that are not ready, to an older one that is", async () => {
    const me = await makeBareAccount("fm-many");
    const ready = await storeInvite("fm-many-ready", me);
    await db.update(invitation).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(invitation.id, ready.id));
    // 25 newer rows sent to this account that are not ready (their address is not the person's, so the look says wrong-email).
    const s = await makeStoreWithRoles("fm-many-noise");
    const inviter = await actorIn(s, "store_manager");
    for (let n = 0; n < 25; n++) {
      const id = await makeInvitation(s.store, inviter.userId, s.roles.vm_worker);
      await db.update(invitation).set({ inviteeId: me, createdAt: new Date(Date.now() - n * 1000) }).where(eq(invitation.id, id));
    }
    expect(await idsFor(me)).toEqual([ready.id]);
  });

  it("lists a store and a company invitation sent to the account, newest first, with their fields", async () => {
    const me = await makeBareAccount("fm-me");
    const a = await storeInvite("fm-a", me);
    await new Promise((r) => setTimeout(r, 20));
    const b = await companyInvite("fm-b", me);
    const list = await invitationsForMe(await viewerOf(me));
    expect(list.map((i) => i.id)).toEqual([b.id, a.id]);
    expect(list[0]).toMatchObject({ kind: "company", placeName: "Test company fm-b", roleName: "Corporate Admin", inviterName: "Test person" });
    expect(list[1]).toMatchObject({ kind: "store", roleName: "Visual Merchandising Worker", inviterName: "Test person" });
    expect(Number.isNaN(Date.parse(list[1].expiresAt))).toBe(false);
  });

  it("does not list another account's invitation, or one sent before the account existed (no invitee)", async () => {
    const me = await makeBareAccount("fm-other-me");
    const other = await makeBareAccount("fm-other");
    const theirs = await storeInvite("fm-theirs", other);
    const linkOnly = await storeInvite("fm-linkonly", me);
    await db.update(invitation).set({ inviteeId: null }).where(eq(invitation.id, linkOnly.id));
    const coLinkOnly = await companyInvite("fm-colink", me);
    await db.update(companyInvitations).set({ inviteeId: null }).where(eq(companyInvitations.id, coLinkOnly.id));
    // Same address as me, but tied to the other account.
    await db.update(invitation).set({ email: await emailOf(me) }).where(eq(invitation.id, theirs.id));
    expect(await idsFor(me)).toEqual([]);
  });

  it("lists nothing while the setting is off, and lists it again when it is back on", async () => {
    const me = await makeBareAccount("fm-switch");
    const a = await storeInvite("fm-switch-s", me);
    await setInAppInvitations(me, false);
    expect(await idsFor(me)).toEqual([]);
    await setInAppInvitations(me, true);
    expect(await idsFor(me)).toEqual([a.id]);
  });

  it("does not list an expired, lapsed, canceled, accepted or rejected invitation", async () => {
    const me = await makeBareAccount("fm-not");
    const expired = await storeInvite("fm-exp", me);
    await db.update(invitation).set({ expiresAt: past() }).where(eq(invitation.id, expired.id));
    const lapsed = await storeInvite("fm-lapse", me);
    await db.delete(member).where(eq(member.userId, lapsed.inviter.userId));
    for (const status of ["canceled", "accepted", "rejected"] as const) {
      const x = await storeInvite(`fm-${status}`, me);
      await db.update(invitation).set({ status }).where(eq(invitation.id, x.id));
    }
    for (const status of ["canceled", "accepted", "declined"] as const) {
      const x = await companyInvite(`fm-co-${status}`, me);
      await db.update(companyInvitations).set({ status }).where(eq(companyInvitations.id, x.id));
    }
    const coExpired = await companyInvite("fm-co-exp", me);
    await db.update(companyInvitations).set({ expiresAt: past() }).where(eq(companyInvitations.id, coExpired.id));
    expect(await idsFor(me)).toEqual([]);
  });

  it("does not list one for a store the person is already in", async () => {
    const me = await makeBareAccount("fm-member");
    const a = await storeInvite("fm-member-s", me);
    await join(a.s.store, me, a.s.roles.vm_worker);
    expect(await idsFor(me)).toEqual([]);
  });

  it("does not list a company invitation to someone in another company, nor one from a paused company", async () => {
    const mine = await makeBareAccount("fm-co");
    await makeCompany("fm-co-mine", mine);
    await companyInvite("fm-co-other", mine);
    expect(await idsFor(mine)).toEqual([]);

    const free = await makeBareAccount("fm-paused");
    const paused = await companyInvite("fm-co-paused", free);
    expect(await idsFor(free)).toEqual([paused.id]);
    await db.update(companies).set({ suspendedAt: new Date() }).where(eq(companies.id, paused.c.id));
    expect(await idsFor(free)).toEqual([]);
  });

  it("agrees with lookInvitation: listed exactly when the look says ready", async () => {
    const me = await makeBareAccount("fm-agree");
    const viewer = await viewerOf(me);
    const ready = await storeInvite("fm-ag-ready", me);
    const expired = await storeInvite("fm-ag-exp", me);
    await db.update(invitation).set({ expiresAt: past() }).where(eq(invitation.id, expired.id));
    const lapsed = await storeInvite("fm-ag-lapse", me);
    await db.delete(member).where(eq(member.userId, lapsed.inviter.userId));
    const inside = await storeInvite("fm-ag-in", me);
    await join(inside.s.store, me, inside.s.roles.vm_worker);
    const renamed = await storeInvite("fm-ag-email", me);
    await db.update(invitation).set({ email: "someone.else@example.test" }).where(eq(invitation.id, renamed.id));
    const full = await storeInvite("fm-ag-full", me);
    const ids = Array.from({ length: 100 }, () => `test_acc_${randomUUID().slice(0, 8)}`);
    filler.push(...ids);
    await db.insert(user).values(ids.map((id) => ({ id, name: "Filler", email: `${id}@example.com` })));
    await db.insert(member).values(ids.map((userId) => ({ id: randomUUID(), organizationId: full.s.store, userId, role: "member", roleId: null, createdAt: new Date() })));
    const pausedStore = await storeInvite("fm-ag-pstore", me);
    await db.insert(storeSuspensions).values({ storeId: pausedStore.s.store, reason: "db test", suspendedByName: "Test" });
    const readyCo = await companyInvite("fm-ag-co", me);
    const pausedCo = await companyInvite("fm-ag-pco", me);
    await db.update(companies).set({ suspendedAt: new Date() }).where(eq(companies.id, pausedCo.c.id));

    const all = [ready, expired, lapsed, inside, renamed, full, pausedStore, readyCo, pausedCo].map((x) => x.id);
    const listed = new Set((await invitationsForMe(viewer)).map((i) => i.id));
    for (const id of all) expect(listed.has(id), id).toBe((await lookInvitation(id, viewer)).state === "ready");
    expect(listed.has(ready.id)).toBe(true);
    expect(listed.has(readyCo.id)).toBe(true);
    expect(listed.has(pausedStore.id)).toBe(true); // a paused store is still ready (lookInvitation)
    expect([expired, lapsed, inside, renamed, full, pausedCo].some((x) => listed.has(x.id))).toBe(false);
  });
});
