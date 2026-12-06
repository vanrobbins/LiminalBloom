// Approving an upgrade request (0.8.10 spec §5.2): ONE batch (the person's grant lock, then one statement) that makes the company, moves
// the store's catalog row to it IN PLACE (same id: no product, carried row or image path changes), gives the store its profile, turns each
// custom role into a company-wide role on the default ladder, removes the requester's own member row (DECISIONS 11-23), moves them out of
// any other company, logs, and decides the request and its thread. Re-checked inside the statement: still pending at that version, store
// still standalone and not paused, requester still its top role and no company owner, no other member in another company, the custom roles as read.
// Runs as the table owner after the admin guard.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { type AdminActor, platformEventFrom, storeEventFrom } from "@/lib/admin/events";
import type { Switch } from "@/lib/access/switches";

import { inOtherCompany, lockPersonGrants } from "./one-company";
import { slugifyCompany } from "./request-rules";
import { upgradeBlock } from "./request-upgrade";
import { upgradeRanks } from "./upgrade-ranks";
import { defaultStoreProblem, isBuiltinName } from "./wide-roles-default";
import { WIDE_ROLE_CAP } from "./wide-roles-text";

type Row = Record<string, unknown>;

export type UpgradeOutcome =
  | { status: "done"; companyId: string; name: string }
  | { status: "gone" | "already" | "slug-taken" | "store-gone" | "store-paused" | "store-changed" | "roles-order" | "role-name" }
  | { status: "owner"; companyName: string }
  | { status: "member-elsewhere"; names: string[] };

type Found = { requesterId: string; companyName: string; storeId: string | null };

/** The store's roles as the statement will move them; null when the custom roles cannot go on the company ladder or would break its nesting. */
/** `ranks` carries each custom role as the plan read it (its store rank `srank` and switches too), so the statement can tell a reorder or a switch edit made since. */
type Planned = { ranks: { id: string; rank: number; srank: number; switches: string[] }[]; members: string[] };

async function plan(storeId: string): Promise<Planned | "order" | "name"> {
  const { rows } = await db.execute<Row>(sql`select id, name, rank, builtin, company_role_id, switches from role_definitions where store_id = ${storeId}`);
  const roles = rows.map((r) => ({ id: String(r.id), name: String(r.name), rank: Number(r.rank), builtin: r.builtin ? String(r.builtin) : null, companyRoleId: r.company_role_id ? String(r.company_role_id) : null, switches: r.switches as Switch[] }));
  const ranks = upgradeRanks(roles);
  if (!ranks || ranks.length > WIDE_ROLE_CAP) return "order";
  const byId = new Map(ranks.map((r) => [r.id, r.rank]));
  const own = roles.filter((r) => byId.has(r.id));
  // A company-wide role may not take a built-in's name (the company's add and edit refuse it too); a later store added to the company would hit the name rule.
  if (own.some((r) => isBuiltinName(r.name))) return "name";
  // Only the custom roles are checked, against the five built-ins at their default ranks (what a store added later would hold).
  if (defaultStoreProblem(own.map((r) => ({ id: r.id, name: r.name, rank: byId.get(r.id)!, switches: r.switches }))) !== null) return "order";
  const { rows: people } = await db.execute<Row>(sql`select user_id from member where organization_id = ${storeId}`);
  return { ranks: own.map((r) => ({ id: r.id, rank: byId.get(r.id)!, srank: r.rank, switches: r.switches })), members: people.map((p) => String(p.user_id)) };
}

export async function approveUpgrade(actor: AdminActor, input: { id: string; version: number }, reason: string, found: Found): Promise<UpgradeOutcome> {
  const { id, version } = input;
  const { storeId } = found;
  if (!storeId) return { status: "store-gone" };
  const slug = slugifyCompany(found.companyName, id);
  const planned = await plan(storeId);
  if (planned === "order") return { status: "roles-order" };
  if (planned === "name") return { status: "role-name" };
  const ranks = JSON.stringify(planned.ranks);
  const count = planned.ranks.length;

  // Every member's grants, not only the requester's: another member accepting a company invite now must not slip into a second company. Sorted, so two approvals never lock in opposite orders.
  const left = sql`left_members l join "user" u on u.id = l.user_id`;
  const event = {
    action: "company_approved",
    targetKind: "company_request",
    targetId: id,
    targetLabel: sql`m.name`,
    companyId: sql`m.id`,
    reason,
    detail: sql`jsonb_build_object('requester', p.person, 'email', p.email, 'leftCompanies', (select count(*) from old), 'upgradedStore', p.store_name)`,
  } as const;
  const [firstLock, ...otherLocks] = [...new Set([found.requesterId, ...planned.members])].sort().map(lockPersonGrants);
  const results = await db.batch([
    firstLock,
    ...otherLocks,
    db.execute<Row>(sql`
    with req as (
      select r.requester_id, r.company_name, r.store_id, u.name as person, u.email, o.name as store_name
      from company_requests r join "user" u on u.id = r.requester_id join organization o on o.id = r.store_id
      where r.id = ${id} and r.status = 'pending' and r.version = ${version} and r.kind = 'upgrade'
        and not exists (select 1 from companies c where c.owner_user_id = r.requester_id)
        and not exists (select 1 from store_profiles sp where sp.store_id = r.store_id)
        and not exists (select 1 from store_suspensions ss where ss.store_id = r.store_id)
        and exists (select 1 from member tm join role_definitions trd on trd.store_id = tm.organization_id and trd.id = tm.role_id where tm.organization_id = r.store_id and tm.user_id = r.requester_id and trd.builtin = 'store_manager')
        and not exists (select 1 from member m2 where m2.organization_id = r.store_id and m2.user_id <> r.requester_id and ${inOtherCompany(sql`m2.user_id`, sql`''::text`)})
        and (select count(*) from role_definitions cr where cr.store_id = r.store_id and cr.builtin is null and cr.company_role_id is null) = ${count}
        and ${count} = (select count(*) from role_definitions cr join jsonb_to_recordset(${ranks}::jsonb) as v(id text, rank int, srank int, switches jsonb) on v.id = cr.id and cr.rank = v.srank and to_jsonb(cr.switches) = v.switches where cr.store_id = r.store_id and cr.builtin is null and cr.company_role_id is null)
      for update of r),
    made as (
      insert into companies (name, slug, owner_user_id)
      select company_name, ${slug}::text, requester_id from req
      on conflict (slug) do nothing
      returning id, name, owner_user_id),
    moved as (update catalogs c set company_id = m.id, store_id = null from made m, req r where c.store_id = r.store_id returning c.id),
    profile as (insert into store_profiles (store_id, company_id) select r.store_id, m.id from req r cross join made m returning store_id),
    wide as (
      insert into company_wide_roles (company_id, name, rank, switches, requires_two_factor)
      select m.id, cr.name, v.rank, cr.switches, cr.requires_two_factor
      from made m cross join req r join role_definitions cr on cr.store_id = r.store_id and cr.builtin is null and cr.company_role_id is null
      join jsonb_to_recordset(${ranks}::jsonb) as v(id text, rank int) on v.id = cr.id
      returning id, name),
    linked as (
      update role_definitions cr set company_role_id = w.id, version = cr.version + 1, updated_at = now()
      from wide w, req r where cr.store_id = r.store_id and cr.builtin is null and cr.company_role_id is null and lower(cr.name) = lower(w.name) returning cr.id),
    own_row as (delete from member om using req r where om.organization_id = r.store_id and om.user_id = r.requester_id returning om.user_id),
    old as (
      select ra.company_id from role_assignments ra where ra.user_id in (select owner_user_id from made)
      union
      select sp.company_id from member m join store_profiles sp on sp.store_id = m.organization_id where m.user_id in (select owner_user_id from made)),
    left_members as (
      delete from member m using store_profiles sp
      where sp.store_id = m.organization_id and m.user_id in (select owner_user_id from made) and sp.company_id in (select company_id from old)
      returning m.organization_id as store_id, m.user_id),
    left_roles as (delete from role_assignments where user_id in (select owner_user_id from made) returning user_id),
    store_log as (${storeEventFrom(sql`l.store_id`, "member_left_company", sql`jsonb_build_object('person', u.name)`, left)}),
    joined_log as (${storeEventFrom(sql`r.store_id`, "store_joined_company", sql`jsonb_build_object('company', m.name)`, sql`req r cross join made m`)}),
    old_log as (
      insert into company_events (company_id, actor_id, actor_name, event, detail)
      select o.company_id, null, 'Liminal Bloom', 'person_left', jsonb_build_object('person', p.person, 'why', 'requested a new company') from old o cross join req p),
    new_log as (
      insert into company_events (company_id, actor_id, actor_name, event, detail)
      select m.id, null, 'Liminal Bloom', 'company_created', jsonb_build_object('name', m.name, 'owner', p.person) from made m cross join req p),
    added_log as (
      insert into company_events (company_id, actor_id, actor_name, event, detail)
      select m.id, null, 'Liminal Bloom', 'store_added', jsonb_build_object('store', p.store_name, 'region', null, 'upgraded', true) from made m cross join req p),
    decided as (
      update company_requests r set status = 'approved', decided_by = ${actor.userId}, decided_by_name = ${actor.name}, decision_reason = ${reason},
        company_id = m.id, version = r.version + 1, updated_at = now()
      from made m where r.id = ${id} and r.status = 'pending' returning r.id),
    thread as (
      update help_requests h set status = 'closed', closed_by = 'admin', updated_at = now(), version = h.version + 1
      where h.company_request_id = ${id} and h.status <> 'closed' and exists (select 1 from made) returning h.id),
    logged as (${platformEventFrom(actor, event, sql`made m cross join req p`)})
    select m.id, m.name from made m`),
  ]);
  const row = results[results.length - 1].rows[0];
  if (row) return { status: "done", companyId: String(row.id), name: String(row.name) };
  return whyNot(found, id, version, slug);
}

/** Nothing changed: say why, in the order a person would fix it. */
async function whyNot(found: Found, id: string, version: number, slug: string): Promise<UpgradeOutcome> {
  const now = (await db.execute<Row>(sql`select status, version, store_id from company_requests where id = ${id}`)).rows[0];
  if (!now || now.status !== "pending" || Number(now.version) !== version) return { status: "already" };
  if (!now.store_id) return { status: "store-gone" };
  const block = await upgradeBlock(found.requesterId, String(now.store_id));
  if (block?.reason === "owner") {
    const owned = (await db.execute<Row>(sql`select name from companies where owner_user_id = ${found.requesterId}`)).rows[0];
    return { status: "owner", companyName: String(owned?.name ?? "") };
  }
  if (block?.reason === "member-elsewhere") return { status: "member-elsewhere", names: block.names };
  // The store still exists (the request keeps its id until it is deleted), so a "gone" here means it has a company now; not its top role means it was changed.
  if (block?.reason === "paused") return { status: "store-paused" };
  if (block) return { status: "store-changed" };
  const taken = await db.execute<Row>(sql`select 1 as taken from companies where slug = ${slug}`);
  return taken.rows[0] ? { status: "slug-taken" } : { status: "already" };
}
