// Declining an invitation against the dev database (spec 0.7.2a 3 rules 3-5): one statement flips the status and
// writes the event, only for the invited email while the invitation is pending, unexpired and not lapsed; a decline
// and an accept at the same time give exactly one winner; a declined row no longer blocks a re-invite and can be removed.

import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { invitation, member, user } from "@/db/auth-schema";
import { companyEvents, companyInvitations, roleAssignments } from "@/db/schema";
import { acceptInvitation } from "@/lib/access/invitation-accept";
import { createInvitation } from "@/lib/access/invite";
import { actorIn, eventsOf, type Setup } from "@/lib/access/people-test";
import { cancelInvitation } from "@/lib/access/people-write";
import { dropPeople, makeInvitation, makeStoreWithRoles } from "@/lib/access/test-roles";
import { acceptCompanyInvitation } from "@/lib/companies/invite-accept";
import { cancelCompanyInvitation, createCompanyInvitation } from "@/lib/companies/invite";
import { dropCompanies, emailOf, makeBareAccount, makeStaffedCompany } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { declineInvitation } from "./decline";

const made: string[] = [];
afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
  if (made.length) await db.delete(user).where(inArray(user.id, made.splice(0)));
});

async function newcomer(email = `new_${randomUUID().slice(0, 8)}@example.test`) {
  const id = `test_acc_${randomUUID().slice(0, 8)}`;
  made.push(id);
  await db.insert(user).values({ id, name: "Nia Newcomer", email });
  return { id, name: "Nia Newcomer", email };
}

async function inviteFor(s: Setup, email: string, extra: Partial<typeof invitation.$inferInsert> = {}) {
  const inviter = await actorIn(s, "store_manager");
  const id = await makeInvitation(s.store, inviter.userId, s.roles.vm_worker);
  await db.update(invitation).set({ email, ...extra }).where(eq(invitation.id, id));
  return id;
}
const statusOf = async (id: string) => (await db.select({ s: invitation.status }).from(invitation).where(eq(invitation.id, id)))[0].s;
const declinedEvents = async (store: string) => (await eventsOf(store)).filter((e) => e.event === "invitation_declined");

describe("declineInvitation (store)", { timeout: 30_000 }, () => {
  it("marks the invitation rejected and logs it, together", async () => {
    const s = await makeStoreWithRoles("dec-ok");
    const nia = await newcomer();
    const id = await inviteFor(s, nia.email);
    expect((await declineInvitation(nia, id)).status).toBe("declined");
    expect(await statusOf(id)).toBe("rejected");
    const events = await declinedEvents(s.store);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ actorId: nia.id, actorName: "Invitee" });
    expect(events[0].detail).toMatchObject({ email: nia.email, role: "Visual Merchandising Worker" });
    // The inviter typed the address, so the log must not teach them the account name behind it.
    expect(JSON.stringify(events[0])).not.toContain("Nia Newcomer");
    expect(JSON.stringify(events[0].detail)).not.toContain(id);
    expect(await declineInvitation(nia, id)).toEqual({ status: "declined" });
  });

  it("refuses a different email and writes nothing", async () => {
    const s = await makeStoreWithRoles("dec-wrong");
    const nia = await newcomer();
    const id = await inviteFor(s, "someone.else@example.test");
    expect(await declineInvitation(nia, id)).toEqual({ status: "wrong-email" });
    expect(await statusOf(id)).toBe("pending");
    expect(await declinedEvents(s.store)).toEqual([]);
  });

  it("refuses an accepted, a cancelled and an already declined one", async () => {
    const s = await makeStoreWithRoles("dec-spent");
    const nia = await newcomer();
    expect(await declineInvitation(nia, await inviteFor(s, nia.email, { status: "accepted" }))).toEqual({ status: "used" });
    expect(await declineInvitation(nia, await inviteFor(s, nia.email, { status: "canceled" }))).toEqual({ status: "cancelled" });
    expect(await declineInvitation(nia, await inviteFor(s, nia.email, { status: "rejected" }))).toEqual({ status: "declined" });
    expect(await declinedEvents(s.store)).toEqual([]);
  });

  it("refuses an expired one and a lapsed one, leaving them pending", async () => {
    const s = await makeStoreWithRoles("dec-dead");
    const nia = await newcomer();
    // One pending row per address per store (0041): the expired one is in another store.
    const expired = await inviteFor(await makeStoreWithRoles("dec-dead-exp"), nia.email, { expiresAt: new Date(Date.now() - 1000) });
    expect(await declineInvitation(nia, expired)).toEqual({ status: "expired" });
    const lapsed = await inviteFor(s, nia.email);
    await db.delete(member).where(eq(member.organizationId, s.store));
    expect(await declineInvitation(nia, lapsed)).toEqual({ status: "lapsed" });
    expect(await statusOf(lapsed)).toBe("pending");
    expect(await declinedEvents(s.store)).toEqual([]);
  });

  it("gives exactly one winner when an accept and a decline arrive together (4 rounds)", async () => {
    const s = await makeStoreWithRoles("dec-race");
    for (let round = 0; round < 4; round++) {
      const nia = await newcomer();
      const id = await inviteFor(s, nia.email);
      const [accepted, declined] = await Promise.all([acceptInvitation(nia, id), declineInvitation(nia, id)]);
      const accepting = accepted.status === "accepted";
      expect(accepting).toBe(declined.status !== "declined");
      expect(accepting ? declined : accepted).toEqual({ status: accepting ? "used" : "declined" });
      expect(await statusOf(id)).toBe(accepting ? "accepted" : "rejected");
      expect(await db.select().from(member).where(eq(member.userId, nia.id))).toHaveLength(accepting ? 1 : 0);
    }
  });

  it("no longer blocks a new invitation to the same address, and Remove works on the declined row", async () => {
    const s = await makeStoreWithRoles("dec-reinvite");
    const nia = await newcomer();
    const actor = await actorIn(s, "store_manager");
    const first = await createInvitation(s.store, actor, nia.email, s.roles.vm_worker);
    if (first.status !== "created") throw new Error(`not created: ${first.status}`);
    expect((await declineInvitation(nia, first.id)).status).toBe("declined");
    expect((await createInvitation(s.store, actor, nia.email, s.roles.vm_worker)).status).toBe("created");
    expect(await cancelInvitation(s.store, actor, first.id)).toMatchObject({ status: "cancelled" });
    expect(await statusOf(first.id)).toBe("canceled");
  });
});

describe("declineInvitation (company)", { timeout: 30_000 }, () => {
  async function invited(s: Awaited<ReturnType<typeof makeStaffedCompany>>) {
    const who = await makeBareAccount("decliner");
    const out = await createCompanyInvitation(s.company.id, { userId: s.owner, role: "owner", name: "Inviter" }, await emailOf(who), "corporate_admin", null);
    if (out.status !== "created") throw new Error(`not created: ${out.status}`);
    return { id: out.id, person: { id: who, name: "Dee Decliner", email: await emailOf(who) } };
  }
  const statusOfCompany = async (id: string) => (await db.select().from(companyInvitations).where(eq(companyInvitations.id, id)))[0].status;
  const eventsFor = async (companyId: string) => (await db.select().from(companyEvents).where(eq(companyEvents.companyId, companyId))).filter((e) => e.event === "company_invitation_declined");

  it("marks the invitation declined and logs it, together", async () => {
    const s = await makeStaffedCompany("dec-co");
    const { id, person } = await invited(s);
    expect((await declineInvitation(person, id)).status).toBe("declined");
    expect(await statusOfCompany(id)).toBe("declined");
    const events = await eventsFor(s.company.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ actorId: person.id, actorName: "Invitee" });
    expect(JSON.stringify(events[0])).not.toContain(person.name);
    expect(events[0].detail).toMatchObject({ email: person.email, role: "Corporate Admin" });
    expect(await declineInvitation(person, id)).toEqual({ status: "declined" });
    expect(await acceptCompanyInvitation(person, id)).toEqual({ status: "declined" });
    expect(await db.select().from(roleAssignments).where(eq(roleAssignments.userId, person.id))).toEqual([]);
  });

  it("refuses another email, an expired one and an accepted one, writing nothing", async () => {
    const s = await makeStaffedCompany("dec-co-no");
    const { id, person } = await invited(s);
    const strangerId = await makeBareAccount("stranger");
    const stranger = { id: strangerId, name: "Sam", email: await emailOf(strangerId) };
    expect(await declineInvitation(stranger, id)).toEqual({ status: "wrong-email" });
    await db.update(companyInvitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(companyInvitations.id, id));
    expect(await declineInvitation(person, id)).toEqual({ status: "expired" });
    await db.update(companyInvitations).set({ status: "accepted", expiresAt: new Date(Date.now() + 1e7) }).where(eq(companyInvitations.id, id));
    expect(await declineInvitation(person, id)).toEqual({ status: "used" });
    expect(await eventsFor(s.company.id)).toEqual([]);
  });

  it("is lapsed when the inviter has lost the authority", async () => {
    const s = await makeStaffedCompany("dec-co-lapse");
    const who = await makeBareAccount("lapsed");
    const out = await createCompanyInvitation(s.company.id, { userId: s.admin, role: "corporate_admin", name: "Admin" }, await emailOf(who), "regional_manager", s.south);
    if (out.status !== "created") throw new Error("not created");
    await db.delete(roleAssignments).where(eq(roleAssignments.userId, s.admin));
    expect(await declineInvitation({ id: who, name: "L", email: await emailOf(who) }, out.id)).toEqual({ status: "lapsed" });
    expect(await statusOfCompany(out.id)).toBe("pending");
  });

  it("gives one winner against an accept (4 rounds), and the declined row can be re-invited and removed", async () => {
    const s = await makeStaffedCompany("dec-co-race");
    for (let round = 0; round < 4; round++) {
      const { id, person } = await invited(s);
      const [accepted, declined] = await Promise.all([acceptCompanyInvitation(person, id), declineInvitation(person, id)]);
      const accepting = accepted?.status === "accepted";
      expect(accepting).toBe(declined.status !== "declined");
      expect(accepting ? declined : accepted).toEqual({ status: accepting ? "used" : "declined" });
    }
    const { id, person } = await invited(s);
    expect((await declineInvitation(person, id)).status).toBe("declined");
    const owner = { userId: s.owner, role: "owner" as const, name: "Inviter" };
    expect((await createCompanyInvitation(s.company.id, owner, person.email, "corporate_admin", null)).status).toBe("created");
    expect((await cancelCompanyInvitation(s.company.id, owner, id)).status).toBe("cancelled");
    expect(await statusOfCompany(id)).toBe("canceled");
  });
});
