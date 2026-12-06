// What blocks Delete account, against the dev database: each blocker names its stores or companies (three at most), changes
// nothing when the delete is tried, and a blocker that appears between the read and the write rolls the whole batch back
// (the invitations deleted first come back, and no audit row exists).

import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { accountBlockers } from "./blockers";
import { deleteAccount, emailHmac } from "./delete";
import { NO_BLOCKERS } from "./delete-rules";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const run = async (q: ReturnType<typeof sql>) => (await db.execute(q)).rows as Record<string, unknown>[];
const emailOf = async (id: string) => (await run(sql`select email from "user" where id = ${id}`))[0].email as string;
const alive = async (id: string) => (await run(sql`select 1 from "user" where id = ${id}`)).length === 1;
const audit = async (email: string) => (await run(sql`select 1 from platform_events where target_label = ${emailHmac(email)}`)).length;

async function tryDelete(id: string) {
  const email = await emailOf(id);
  // A pending invitation to the address: the batch deletes it first, so a refusal must bring it back.
  const invite = `t45b-${randomUUID().slice(0, 8)}`;
  const store = await makeStoreWithRoles("t0045b-inv");
  await db.execute(sql`insert into invitation (id, organization_id, email, expires_at, inviter_id) values (${invite}, ${store.store}, ${email}, now() + interval '2 days', ${(await makePerson(store.store, store.roles.store_manager)).userId})`);
  const outcome = await deleteAccount({ id, email });
  return { outcome, email, invitationKept: (await run(sql`select 1 from invitation where id = ${invite}`)).length === 1 };
}

describe("accountBlockers", () => {
  it("is empty for someone with nothing in the way", async () => {
    const a = await makeStoreWithRoles("t0045b-free");
    await makePerson(a.store, a.roles.store_manager);
    const person = await makePerson(a.store, a.roles.sales_associate);
    expect(await accountBlockers(person.userId)).toEqual(NO_BLOCKERS);
  });

  it("names a company they own, and refuses the delete with nothing changed", async () => {
    const owner = await makeBareAccount("t0045b-owner");
    const company = await makeCompany("t0045b-own", owner);
    const b = await accountBlockers(owner);
    expect(b.owns).toEqual([`Test company t0045b-own`]);
    expect(company.id).toBeTruthy();
    const { outcome, email, invitationKept } = await tryDelete(owner);
    expect(outcome).toEqual({ status: "changed" });
    expect(await alive(owner)).toBe(true);
    expect(await audit(email)).toBe(0);
    // the invitation belongs to a different address here; the next tests check it comes back
    expect(invitationKept).toBe(true);
  });

  it("names a standalone store where they are the only Store Manager and others work", async () => {
    const s = await makeStoreWithRoles("t0045b-only-sm");
    const boss = await makePerson(s.store, s.roles.store_manager);
    await makePerson(s.store, s.roles.sales_associate);
    expect((await accountBlockers(boss.userId)).onlyManager).toHaveLength(1);
    const { outcome, email } = await tryDelete(boss.userId);
    expect(outcome).toEqual({ status: "changed" });
    expect(await alive(boss.userId)).toBe(true);
    expect(await audit(email)).toBe(0);
  });

  it("does not block a second Store Manager, and names a store where they are the only person", async () => {
    const s = await makeStoreWithRoles("t0045b-two-sm");
    const one = await makePerson(s.store, s.roles.store_manager);
    await makePerson(s.store, s.roles.store_manager);
    expect((await accountBlockers(one.userId)).onlyManager).toEqual([]);
    const lonely = await makeStoreWithRoles("t0045b-lonely");
    const solo = await makePerson(lonely.store, lonely.roles.store_manager);
    expect((await accountBlockers(solo.userId)).onlyMember).toHaveLength(1);
    expect((await tryDelete(solo.userId)).outcome).toEqual({ status: "changed" });
    expect(await alive(solo.userId)).toBe(true);
  });

  it("marks a paused standalone store so the message points to Help", async () => {
    const s = await makeStoreWithRoles("t0045b-paused");
    const solo = await makePerson(s.store, s.roles.store_manager);
    await db.execute(sql`insert into store_suspensions (store_id, reason, suspended_by_name) values (${s.store}, 'test', 'T')`);
    const b = await accountBlockers(solo.userId);
    expect(b.onlyMember).toHaveLength(1);
    expect(b.paused).toEqual(b.onlyMember);
  });

  it("never blocks on a company store, even as its only member", async () => {
    const owner = await makeBareAccount("t0045b-co-owner");
    const co = await makeCompany("t0045b-cs", owner);
    const store = await makeCompanyStore(co.id, null, "t0045b-cs-store");
    const solo = await makePerson(store.store, store.roles.store_manager);
    expect(await accountBlockers(solo.userId)).toEqual(NO_BLOCKERS);
  });

  it("names at most three of a kind", async () => {
    const solo = await makeBareAccount("t0045b-many");
    for (const n of [1, 2, 3, 4]) {
      const s = await makeStoreWithRoles(`t0045b-many${n}`);
      await db.execute(sql`insert into member (id, organization_id, user_id, role, role_id, created_at) values (${randomUUID()}, ${s.store}, ${solo}, 'member', ${s.roles.store_manager}, now())`);
    }
    expect((await accountBlockers(solo)).onlyMember).toHaveLength(3);
  });

  it("a blocker that appears between the read and the write rolls the batch back: reply changed, nothing deleted, no audit row", async () => {
    const s = await makeStoreWithRoles("t0045b-race");
    await makePerson(s.store, s.roles.store_manager);
    const person = await makePerson(s.store, s.roles.sales_associate);
    expect(await accountBlockers(person.userId)).toEqual(NO_BLOCKERS);
    const email = await emailOf(person.userId);
    const invite = `t45b-race-${randomUUID().slice(0, 8)}`;
    await db.execute(sql`insert into invitation (id, organization_id, email, expires_at, inviter_id) values (${invite}, ${s.store}, ${email}, now() + interval '2 days', ${person.userId})`);
    const other = await makeBareAccount("t0045b-race-inviter");
    await db.execute(sql`update invitation set inviter_id = ${other} where id = ${invite}`);
    const outcome = await deleteAccount({ id: person.userId, email }, async () => {
      await makeCompany("t0045b-race-co", person.userId);
    });
    expect(outcome).toEqual({ status: "changed" });
    expect(await alive(person.userId)).toBe(true);
    expect(await run(sql`select 1 from invitation where id = ${invite}`)).toHaveLength(1);
    expect(await audit(email)).toBe(0);
  });
});
