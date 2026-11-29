// The SQL pieces every company-wide role write shares (spec 0.7.1d, 4.1; D0 findings 1 and 5). They are CTEs, so a
// write is still one statement. Lock order, everywhere: the `companies` row, then the roles of every store of the
// company by (store_id, id), then the company's own roles. Nothing here takes user text except as a bound value.

import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { COMPANY_ROLES, companyRole, type CompanyRoleKey } from "@/lib/access/company-roles";
import type { CompanySwitch } from "@/lib/access/company-switches";
import type { NestingProblem } from "@/lib/access/nesting";
import { isDeadlock, refusedBy, rowsOf } from "@/lib/access/roles-write";

import type { CompanyActor } from "./events";
import type { CompanyLadderRead } from "./wide-roles-read";

/** A company person as the action builds it from the session: the role is re-checked in the statement. */
export type WideRoleActor = CompanyActor & { role: CompanyRoleKey };

export type WideRefusal =
  | { status: "forbidden" | "stale" | "gone" | "invalid" | "empty-name" | "long-name" | "full" | "grant" }
  /** `store` names the first store that already has the name; null for the company's own list (or a clash only the database saw). */
  | { status: "taken"; store: string | null }
  /** `store` is null when only a store added later would break nesting (spec 0.7.1d). */
  | { status: "nesting"; store: string | null; problem: NestingProblem };

export const isWideRefusal = (x: { rows: unknown[] } | WideRefusal): x is WideRefusal => "status" in x;

/** The role holds `company.roles` (the bundles in company-roles.ts decide, never a rank number written here). */
export const mayManageWide = (actor: WideRoleActor): boolean => companyRole(actor.role).companySwitches.includes("company.roles");

/**
 * First `company_row`, then `locked` (every role of every store with a `store_profiles` row for this company, `of rd` so
 * the profile stays unlocked and a region move does not wait), then `defs`. Each reads the one before it so the order
 * cannot be rearranged by the planner. FOR UPDATE hands back the newest committed version after waiting.
 */
export const wideLocks = (companyId: string) => sql`
  company_row as materialized (select id, name, updated_at, owner_user_id from companies where id = ${companyId} for update),
  locked as materialized (
    select rd.id, rd.store_id, rd.name, rd.rank, rd.builtin, rd.switches, rd.version, rd.updated_at, rd.company_role_id
    from role_definitions rd join store_profiles sp on sp.store_id = rd.store_id
    where sp.company_id = (select id from company_row)
    order by rd.store_id, rd.id for update of rd),
  defs as materialized (
    select w.id, w.name, w.rank, w.switches, w.requires_two_factor, w.version from company_wide_roles w
    where w.company_id = (select id from company_row) and (select count(*) from locked) >= 0
    order by w.id for update)`;

/**
 * `ok`: the roles are exactly those the write was planned from. Per store the same ids and ranks and the Store Manager
 * row untouched (a role added in a store bumps that stamp, `touchStamps`); the company's own roles the same ids and
 * ranks; and the `companies.updated_at` stamp as read, which a store added mid-write bumps (`addCompanyStore`) and which
 * every company-wide write bumps too, so two writes planned from the same read cannot both go through.
 */
export function companyPins(read: CompanyLadderRead): SQL {
  const roles = read.stores.flatMap((s) => s.roles.map((r) => ({ store_id: s.id, id: r.id, rank: r.rank })));
  const stamps = read.stores.flatMap((s) => (s.stamp === null ? [] : [{ store_id: s.id, stamp: s.stamp }]));
  const defs = read.definitions.map((d) => ({ id: d.id, rank: d.rank }));
  return sql`pins as materialized (
    select (select updated_at::text from company_row) = ${read.company.stamp}::text
      and (select count(*) from locked) = ${roles.length}
      and (select count(distinct store_id) from locked) = ${read.stores.length}
      and (select count(*) from locked l join jsonb_to_recordset(${JSON.stringify(roles)}::jsonb) as s(store_id text, id text, rank int) on s.id = l.id and s.store_id = l.store_id and s.rank = l.rank) = ${roles.length}
      and (select count(*) from locked l join jsonb_to_recordset(${JSON.stringify(stamps)}::jsonb) as s(store_id text, stamp text) on s.store_id = l.store_id and l.builtin = 'store_manager' and l.updated_at::text = s.stamp) = ${stamps.length}
      and (select count(*) from defs) = ${defs.length}
      and (select count(*) from defs d join jsonb_to_recordset(${JSON.stringify(defs)}::jsonb) as s(id text, rank int) on s.id = d.id and s.rank = d.rank) = ${defs.length} as ok)`;
}

/**
 * The nesting rule over `final` (store_id, id, name, rank, switches after the change, `was` before it, null for a role
 * new or moved), within each store: `nestingBad` (roles-sql.ts) with `hi.store_id = lo.store_id`. The first failing
 * store's id comes back, ordered, so a refusal can name it.
 */
export const nestingBadByStore = sql`bad as materialized (
  select lo.store_id from final lo
    join final hi on hi.store_id = lo.store_id and hi.rank < lo.rank
    cross join lateral unnest(lo.switches) as u(s)
  where u.s <> all (hi.switches)
    and (lo.was is null or u.s <> all (lo.was) or hi.was is null or u.s = any (hi.was))
  order by lo.store_id limit 1)`;

/** True while the actor still holds a company role whose bundle has `company.roles`: the owner, or an assignment. */
function actorHolds(companyId: string, actorId: string, wanted: CompanySwitch): SQL {
  const keys = COMPANY_ROLES.filter((r) => r.companySwitches.includes(wanted)).map((r) => r.key);
  const owner = keys.includes("owner") ? sql`exists (select 1 from company_row where owner_user_id = ${actorId}::text)` : sql`false`;
  const held = keys.filter((k) => k !== "owner");
  const assigned =
    held.length > 0
      ? sql`exists (select 1 from role_assignments ra where ra.company_id = ${companyId}::text and ra.user_id = ${actorId}::text and ra.role::text in (${sql.join(held.map((k) => sql`${k}`), sql`, `)}) for share)`
      : sql`false`;
  return sql`(${owner} or ${assigned})`;
}

/** `go`: pinned, the actor still holds `company.roles`, nothing breaks nesting, and `extra` (a write's own pin, such as its versions). Every write CTE is gated on it. */
export const wideGo = (companyId: string, actor: WideRoleActor, extra: SQL = sql`true`) =>
  sql`go as materialized (select coalesce((select ok from pins), false) and ${actorHolds(companyId, actor.userId, "company.roles")} and ${extra} and not exists (select 1 from bad) as ok)`;

/** The company's own stamp, written when the write goes ahead. */
export const touchCompany = (companyId: string) => sql`touched_company as (update companies set updated_at = clock_timestamp() where id = ${companyId} and (select ok from go) returning id)`;

/** The Store Manager row of every store named by the CTE `from` (a fixed name in the caller's SQL, with a `store_id` column): a store-side write planned before this fails its pin. */
export const touchStamps = (from: string) =>
  sql`touched_stores as (update role_definitions sm set updated_at = clock_timestamp() where sm.builtin = 'store_manager' and sm.store_id in (select store_id from ${sql.raw(from)}) and (select ok from go) returning sm.id)`;

/** One access_events row per row of the CTE `from` (with `store_id`), each naming the company so a store reads "Mara (Acme) added Educator". `detail` is jsonb. */
export const logStores = (actor: WideRoleActor, event: string, from: string, detail: SQL) =>
  sql`insert into access_events (store_id, actor_id, actor_name, event, detail)
    select r.store_id, ${actor.userId}::text, ${actor.name}::text, ${event}::text, ${detail} || jsonb_build_object('company', (select name from company_row)) from ${sql.raw(from)} r returning id`;

/** Runs a company-wide write; a duplicate name (found only by the database) is "taken", a lost rank slot, a role someone still holds or a deadlock is "stale", anything else is thrown. */
export async function runWideWrite(write: SQL): Promise<{ rows: Record<string, unknown>[] } | WideRefusal> {
  try {
    return { rows: await rowsOf(write) };
  } catch (error) {
    if (["company_wide_roles_name_unique", "role_definitions_name_unique"].some((c) => refusedBy(error, c))) return { status: "taken", store: null };
    if (["company_wide_roles_rank_unique", "role_definitions_rank_unique", "member_role_fk", "invitation_role_fk", "role_definitions_company_role_unique"].some((c) => refusedBy(error, c)) || isDeadlock(error)) return { status: "stale" };
    throw error;
  }
}

/** For writes that cannot break nesting (a rename, two-factor): the `bad` CTE `wideGo` reads, always empty. */
export const noNesting = sql`bad as materialized (select null::text as store_id where false)`;

/** After a write matched nothing: whether the actor still holds `company.roles` (else "forbidden"; otherwise the pins failed: "stale"). */
export async function whyNothing(companyId: string, actor: WideRoleActor): Promise<"forbidden" | "stale"> {
  const rows = await rowsOf(sql`with company_row as (select id, owner_user_id from companies where id = ${companyId}) select ${actorHolds(companyId, actor.userId, "company.roles")} as ok`);
  return rows[0]?.ok === true ? "stale" : "forbidden";
}
