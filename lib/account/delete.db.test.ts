// Deleting an account against the dev database (0.8.10.5): a populated person goes in one call, every column that pointed at
// them is cleared with the name snapshots kept, what was addressed to their email goes, and one audit row exists with no name or
// address. A blocked delete changes nothing at all, not even the invitations the batch deletes first.

import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount, makeCompany } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { accountBlockers } from "./blockers";
import { deleteAccount, emailHmac } from "./delete";

afterAll(async () => {
  await db.execute(sql`update store_deletions set cleanup_done_at = now() where store_name like 'T0045d %' and cleanup_done_at is null`);
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const run = async (q: ReturnType<typeof sql>) => (await db.execute(q)).rows as Record<string, unknown>[];
const emailOf = async (id: string) => ((await run(sql`select email from "user" where id = ${id}`))[0].email as string);
const exists = async (id: string) => (await run(sql`select 1 from "user" where id = ${id}`)).length === 1;

/** Alice: a Sales Associate in two standalone stores that have another Store Manager, so nothing blocks her. */
async function populated() {
  const a = await makeStoreWithRoles("t0045d-a");
  const b = await makeStoreWithRoles("t0045d-b");
  const bobA = await makePerson(a.store, a.roles.store_manager);
  await makePerson(b.store, b.roles.store_manager);
  const alice = await makePerson(a.store, a.roles.sales_associate);
  await db.execute(sql`insert into member (id, organization_id, user_id, role, role_id, created_at) values (${randomUUID()}, ${b.store}, ${alice.userId}, 'member', ${b.roles.sales_associate}, now())`);
  const id = alice.userId;
  const email = await emailOf(id);
  const co = await makeCompany("t0045d-co", bobA.userId);
  const other = await makeBareAccount("t0045d-other");

  await db.execute(sql`insert into access_events (store_id, actor_id, actor_name, event) values (${a.store}, ${id}, 'Alice Actor', 'x')`);
  await db.execute(sql`insert into company_events (company_id, actor_id, actor_name, event) values (${co.id}, ${id}, 'Alice Actor', 'x')`);
  await db.execute(sql`insert into platform_events (actor_id, actor_name, action, target_kind, target_id, target_label, reason) values (${id}, 'Alice Actor', 'x', 'user', 't', 't', 'r')`);
  await db.execute(sql`insert into key_events (store_id, event, key_version, actor_id) values (${a.store}, 'created', 7001, ${id})`);
  await db.execute(sql`insert into store_deletions (store_id, store_name, store_slug, rooms, via, deleted_by, deleted_by_name, counts, cleanup_done_at) values (${`gone_${randomUUID().slice(0, 8)}`}, 'T0045d Gone', 's', '{}', 'store', ${id}, 'Alice Actor', ${JSON.stringify({ products: 0, planograms: 0, fixtures: 0, people: 0 })}::jsonb, now())`);
  await db.execute(sql`insert into tasks (store_id, title, assigned_to, assigned_to_name, created_by, created_by_name, completed_by, completed_by_name) values (${a.store}, 'Do it', ${id}, 'Alice Actor', ${id}, 'Alice Actor', ${id}, 'Alice Actor')`);
  await db.execute(sql`insert into ai_requests (store_id, user_id, person_name, provider, model, purpose, outcome, finished_at) values (${a.store}, ${id}, 'Alice Actor', 'anthropic', 'm', 'test_run', 'ok', now())`);
  const [help] = await run(sql`insert into help_requests (requester_id, kind) values (${id}, 'other') returning id`);
  await db.execute(sql`insert into help_messages (request_id, author_id, author_name, body) values (${help.id as string}, ${id}, 'Alice Actor', 'hi')`);
  await db.execute(sql`insert into passkey (id, public_key, user_id, credential_id, counter, device_type, backed_up) values (${randomUUID()}, 'k', ${id}, ${randomUUID()}, 0, 'single', false)`);
  await db.execute(sql`insert into two_factor (id, secret, backup_codes, user_id) values (${randomUUID()}, 's', 'b', ${id})`);
  // Plans: one Alice owns (shared to another), one shared to her
  const [mine] = await run(sql`insert into schedule_plans (owner_id, name, time_zone) values (${id}, 'T0045d mine', 'America/New_York') returning id`);
  await db.execute(sql`insert into schedule_plan_shares (plan_id, email, role) values (${mine.id as string}, 'friend@example.test', 'viewer')`);
  const [theirs] = await run(sql`insert into schedule_plans (owner_id, name, time_zone) values (${other}, 'T0045d theirs', 'America/New_York') returning id`);
  await db.execute(sql`insert into schedule_plan_shares (plan_id, email, role) values (${theirs.id as string}, ${email}, 'viewer')`);
  // Attached to her account under an older address
  await db.execute(sql`insert into schedule_plan_shares (plan_id, email, role, user_id) values (${theirs.id as string}, ${`old-${id}@example.test`}, 'viewer', ${id})`);
  // Invitations: sent by Alice (they go with her), sent to her address (pending or already accepted: both go)
  await db.execute(sql`insert into invitation (id, organization_id, email, expires_at, inviter_id) values (${`t45d-sent-${id}`}, ${a.store}, 'someone@example.test', now() + interval '2 days', ${id})`);
  await db.execute(sql`insert into invitation (id, organization_id, email, expires_at, inviter_id) values (${`t45d-to-${id}`}, ${b.store}, ${email.toUpperCase()}, now() + interval '2 days', ${bobA.userId})`);
  await db.execute(sql`insert into invitation (id, organization_id, email, expires_at, inviter_id, status) values (${`t45d-done-${id}`}, ${b.store}, ${email}, now() + interval '2 days', ${bobA.userId}, 'accepted')`);
  await db.execute(sql`insert into company_invitations (id, company_id, email, role, expires_at) values (${`t45d-co-${id}`}, ${co.id}, ${email}, 'corporate_admin', now() + interval '2 days')`);
  return { id, email, a, b, bobA, co, other, help: help.id as string, mine: mine.id as string, theirs: theirs.id as string };
}

describe("deleteAccount", () => {
  it("two people deleting at the same moment cannot both pass: the last two Store Managers of a store", async () => {
    const s = await makeStoreWithRoles("t0045d-race");
    const one = await makePerson(s.store, s.roles.store_manager);
    const two = await makePerson(s.store, s.roles.store_manager);
    const results = await Promise.all([one, two].map(async (who) => deleteAccount({ id: who.userId, email: await emailOf(who.userId) })));
    expect(results.map((r) => r.status).sort()).toEqual(["changed", "deleted"]);
    expect(await run(sql`select 1 from member where organization_id = ${s.store}`)).toHaveLength(1);
  });

  it("removes the person, clears what pointed at them keeping the name snapshots, and records one audit row without a name or address", async () => {
    const p = await populated();
    expect(await deleteAccount({ id: p.id, email: p.email })).toEqual({ status: "deleted" });
    expect(await exists(p.id)).toBe(false);
    // Cleared, with the name kept
    for (const [table, col, nameCol] of [
      ["access_events", "actor_id", "actor_name"],
      ["company_events", "actor_id", "actor_name"],
      ["platform_events", "actor_id", "actor_name"],
      ["tasks", "assigned_to", "assigned_to_name"],
      ["tasks", "created_by", "created_by_name"],
      ["tasks", "completed_by", "completed_by_name"],
      ["ai_requests", "user_id", "person_name"],
      ["store_deletions", "deleted_by", "deleted_by_name"],
    ] as const) {
      const rows = await run(sql.raw(`select "${col}" as c, "${nameCol}" as n from "${table}" where "${nameCol}" = 'Alice Actor'`));
      expect(rows.length, table).toBeGreaterThan(0);
      for (const r of rows) expect(r, `${table}.${col}`).toEqual({ c: null, n: "Alice Actor" });
    }
    expect((await run(sql`select actor_id from key_events where store_id = ${p.a.store} and key_version = 7001`))[0].actor_id).toBeNull();
    // Gone with the account
    expect(await run(sql`select 1 from help_requests where id = ${p.help}`)).toHaveLength(0);
    expect(await run(sql`select 1 from passkey where user_id = ${p.id}`)).toHaveLength(0);
    expect(await run(sql`select 1 from two_factor where user_id = ${p.id}`)).toHaveLength(0);
    expect(await run(sql`select 1 from member where user_id = ${p.id}`)).toHaveLength(0);
    expect(await run(sql`select 1 from schedule_plans where id = ${p.mine}`)).toHaveLength(0);
    expect(await run(sql`select 1 from schedule_plan_shares where plan_id = ${p.mine}`)).toHaveLength(0);
    expect(await run(sql`select 1 from invitation where id = ${`t45d-sent-${p.id}`}`)).toHaveLength(0);
    // Addressed to the email: every status goes (any case), another person's plan stays
    expect(await run(sql`select 1 from invitation where id = ${`t45d-to-${p.id}`}`)).toHaveLength(0);
    expect(await run(sql`select 1 from company_invitations where id = ${`t45d-co-${p.id}`}`)).toHaveLength(0);
    expect(await run(sql`select 1 from schedule_plan_shares where plan_id = ${p.theirs}`)).toHaveLength(0);
    expect(await run(sql`select 1 from invitation where id = ${`t45d-done-${p.id}`}`)).toHaveLength(0);
    expect(await run(sql`select 1 from schedule_plans where id = ${p.theirs}`)).toHaveLength(1);
    // The audit row: the HMAC and nothing readable
    const events = await run(sql`select * from platform_events where action = 'account_deleted' and target_label = ${emailHmac(p.email)}`);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ actor_id: null, actor_name: "Account holder", target_kind: "user" });
    const text = JSON.stringify(events[0]).toLowerCase();
    expect(text).not.toContain(p.email.toLowerCase());
    expect(text).not.toContain("alice");
  });

  it("a second delete of an account that is already gone is a quiet no-op and writes no second audit row", async () => {
    const who = await makeBareAccount("t0045d-twice");
    const email = await emailOf(who);
    expect(await deleteAccount({ id: who, email })).toEqual({ status: "deleted" });
    expect(await deleteAccount({ id: who, email })).toEqual({ status: "deleted" });
    expect(await run(sql`select 1 from platform_events where action = 'account_deleted' and target_label = ${emailHmac(email)}`)).toHaveLength(1);
  });
});
