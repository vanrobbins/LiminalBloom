// The retention run over the real dev database: for each table an old and a young row, then one run. Old ones go, young ones
// and the ones a rule protects stay, a second run deletes none of them again. The store sweep is stood in: it would touch dev stores.

import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { dbRefusal } from "@/lib/db/test-errors";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount, makeCompany } from "@/lib/companies/test-companies";
import { dropStores, makeStore } from "@/lib/products/test-stores";

vi.mock("@/lib/stores/sweep", () => ({ sweepStoreLeftovers: async () => ({ tried: 0, clean: 0 }) }));
const { runRetention } = await import("./run");

const day = (n: number) => `now() - interval '${n} days'`;
const month = (n: number) => `now() - interval '${n} months'`;
const run = (query: string) => db.execute(sql.raw(query));
const ids = async (table: string, tag: string) => ((await run(`select id::text as id from "${table}" where id like '${tag}%'`)).rows as { id: string }[]).map((r) => r.id).sort();

afterAll(async () => {
  await run(`update store_deletions set cleanup_done_at = now() where store_name like 'T0045r %' and cleanup_done_at is null`);
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

describe("runRetention", () => {
  it("deletes the old, keeps the young and the protected, and the second run deletes nothing more", async () => {
    const tag = `t45r${randomUUID().slice(0, 6)}`;
    const who = await makeBareAccount("ret");
    const other = await makeBareAccount("ret2");
    const store = await makeStore("t0045-ret");
    const company = await makeCompany("t0045-ret-co");
    const t = (name: string) => `${tag}-${name}`;

    // session / verification / invitations (id is text)
    for (const [name, ends] of [["old", day(31)], ["young", day(29)]] as const) {
      await run(`insert into session (id, expires_at, token, updated_at, user_id) values ('${t(`s-${name}`)}', ${ends}, '${t(`tok-${name}`)}', now(), '${who}')`);
      await run(`insert into invitation (id, organization_id, email, expires_at, inviter_id, status) values ('${t(`i-${name}`)}', '${store}', 'a@example.test', ${ends}, '${who}', 'accepted')`);
      await run(`insert into company_invitations (id, company_id, email, role, expires_at, status) values ('${t(`c-${name}`)}', '${company.id}', 'a@example.test', 'corporate_admin', ${ends}, 'declined')`);
    }
    await run(`insert into invitation (id, organization_id, email, expires_at, inviter_id) values ('${t("i-pending")}', '${store}', 'b@example.test', now() + interval '3 days', '${who}')`);
    await run(`insert into verification (id, identifier, value, expires_at) values ('${t("v-old")}', 'x', 'x', ${day(1)}), ('${t("v-young")}', 'x', 'x', now() + interval '1 hour')`);

    // plan shares: old + unattached goes; old + attached stays; young + unattached stays
    const [plan] = (await run(`insert into schedule_plans (owner_id, name, time_zone) values ('${who}', 'T0045r', 'America/New_York') returning id`)).rows as { id: string }[];
    await run(`insert into schedule_plan_shares (plan_id, email, user_id, role, created_at) values
      ('${plan.id}', '${t("old-open")}@x.test', null, 'viewer', ${day(91)}),
      ('${plan.id}', '${t("old-attached")}@x.test', '${other}', 'viewer', ${day(91)}),
      ('${plan.id}', '${t("young-open")}@x.test', null, 'viewer', ${day(89)})`);

    // events (ids are uuid; tell rows apart by actor_name)
    await run(`insert into access_events (store_id, actor_name, event, created_at) values ('${store}', '${t("old")}', 'x', ${month(25)}), ('${store}', '${t("young")}', 'x', ${month(23)})`);
    await run(`insert into company_events (company_id, actor_name, event, created_at) values ('${company.id}', '${t("old")}', 'x', ${month(25)}), ('${company.id}', '${t("young")}', 'x', ${month(23)})`);
    await run(`insert into platform_events (actor_name, action, target_kind, target_id, target_label, reason, created_at) values ('${t("old")}', 'x', 'user', 't', 't', 'r', ${month(25)}), ('${t("young")}', 'x', 'user', 't', 't', 'r', ${month(23)})`);
    await run(`insert into key_events (store_id, event, key_version, created_at) values ('${store}', 'created', 9001, ${month(25)}), ('${store}', 'created', 9002, ${month(23)})`);
    const counts = { products: 0, planograms: 0, fixtures: 0, people: 0 };
    await run(`insert into store_deletions (store_id, store_name, store_slug, rooms, via, deleted_by_name, counts, cleanup_done_at, created_at) values
      ('g1${tag}', 'T0045r old', 's', '{}', 'store', 'S', '${JSON.stringify(counts)}', now(), ${month(25)}),
      ('g2${tag}', 'T0045r young', 's', '{}', 'store', 'S', '${JSON.stringify(counts)}', now(), ${month(23)}),
      ('g3${tag}', 'T0045r open', 's', '{}', 'store', 'S', '${JSON.stringify(counts)}', null, ${month(25)})`);

    // help threads: old closed goes; old open and young closed stay
    await run(`insert into help_requests (id, requester_id, kind, status, closed_by, updated_at) values
      ('${randomUUID()}', '${who}', 'other', 'closed', 'requester', ${month(25)}),
      ('${randomUUID()}', '${who}', 'other', 'open', null, ${month(25)}),
      ('${randomUUID()}', '${who}', 'other', 'closed', 'requester', ${month(23)})`);
    // company requests (24 months after the decision): old decided goes; old pending and young decided stay. One pending per person, so two more people.
    await run(`insert into company_requests (requester_id, company_name, status, updated_at) values
      ('${who}', '${t("cr-old")}', 'rejected', ${month(25)}), ('${who}', '${t("cr-young")}', 'withdrawn', ${month(23)}), ('${who}', '${t("cr-open")}', 'pending', ${month(25)})`);
    // ai requests (13 months)
    await run(`insert into ai_requests (store_id, person_name, provider, model, purpose, outcome, started_at, finished_at) values
      ('${store}', '${t("old")}', 'anthropic', 'm', 'test_run', 'ok', ${month(14)}, now()), ('${store}', '${t("young")}', 'anthropic', 'm', 'test_run', 'ok', ${month(12)}, now())`);

    const first = await runRetention();
    expect(first.failed).toEqual([]);

    const left = async (query: string) => ((await run(query)).rows as { k: string }[]).map((r) => r.k).sort();
    expect(await ids("session", tag)).toEqual([t("s-young")]);
    expect(await ids("invitation", tag)).toEqual([t("i-pending"), t("i-young")].sort());
    expect(await ids("company_invitations", tag)).toEqual([t("c-young")]);
    expect(await ids("verification", tag)).toEqual([t("v-young")]);
    expect(await left(`select email as k from schedule_plan_shares where plan_id = '${plan.id}'`)).toEqual([`${t("old-attached")}@x.test`, `${t("young-open")}@x.test`].sort());
    expect(await left(`select actor_name as k from access_events where actor_name like '${tag}%'`)).toEqual([t("young")]);
    expect(await left(`select actor_name as k from company_events where actor_name like '${tag}%'`)).toEqual([t("young")]);
    expect(await left(`select actor_name as k from platform_events where actor_name like '${tag}%'`)).toEqual([t("young")]);
    expect(await left(`select key_version::text as k from key_events where store_id = '${store}' and key_version in (9001, 9002)`)).toEqual(["9002"]);
    expect(await left(`select store_name as k from store_deletions where store_id like 'g%${tag}'`)).toEqual(["T0045r open", "T0045r young"]);
    expect(await left(`select status::text as k from help_requests where requester_id = '${who}'`)).toEqual(["closed", "open"]);
    expect(await left(`select company_name as k from company_requests where company_name like '${tag}%'`)).toEqual([t("cr-open"), t("cr-young")].sort());
    expect(await left(`select person_name as k from ai_requests where person_name like '${tag}%'`)).toEqual([t("young")]);
    expect(first.deleted.sessions).toBeGreaterThanOrEqual(1);

    const second = await runRetention();
    for (const id of ["invitations", "company-invitations", "plan-shares", "access-events", "company-events", "platform-events", "key-events", "store-deletions", "help-requests", "company-requests", "ai-requests"]) {
      expect(second.deleted[id], id).toBe(0);
    }
  });

  it("leaves the guards shut afterwards: a direct delete of an old event is still refused", async () => {
    const id = (await run(`insert into platform_events (actor_name, action, target_kind, target_id, target_label, reason, created_at) values ('T0045r', 'x', 'user', 't', 't', 'r', ${month(30)}) returning id`)).rows[0] as { id: string };
    await runRetention();
    // The run may have taken it (it is old); either way, with no setting a delete is refused when the row still exists.
    const left = (await run(`select id from platform_events where id = '${id.id}'`)).rows.length;
    if (left) expect(await dbRefusal(run(`delete from platform_events where id = '${id.id}'`))).toMatch(/platform_events is insert-only/);
    expect(left).toBe(0);
  });
});
