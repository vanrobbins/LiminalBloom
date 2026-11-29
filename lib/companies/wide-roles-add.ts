// Adding a company-wide role (spec 0.7.1d, 4.2): ONE statement locks the company and every store's roles, pins them
// to what the person saw, checks nesting in each store, renumbers where a gap is full, inserts the definition and a
// copy in every store, and logs. Refusals come in the spec's order; the statement then holds the same rules however it
// was reached, so a refusal here only gives the reason (and names the store). Runs as the table owner, filtered by the
// company id by hand; the company and the actor come from the action's guard, never the browser.

import "server-only";

import { sql } from "drizzle-orm";

import { nestingProblem } from "@/lib/access/nesting";
import { canGrant } from "@/lib/access/rank";
import { companyRole } from "@/lib/access/company-roles";
import { requiresTwoFactorByDefault, withLockedSwitches } from "@/lib/access/roles";
import { checkName, sameName } from "@/lib/access/roles-write";
import { textArray } from "@/lib/access/roles-sql";
import type { Switch } from "@/lib/access/switches";

import { logCompanyEvent } from "./events";
import { companyLadder, companyRankBelow, NEW_WIDE_ROLE_ID, type LadderRef } from "./wide-roles-ladder";
import { defaultStoreProblem, isBuiltinName } from "./wide-roles-default";
import { placeCopyBelow } from "./wide-roles-place";
import { readCompanyLadder, type CompanyLadderRead } from "./wide-roles-read";
import { companyPins, isWideRefusal, logStores, mayManageWide, nestingBadByStore, runWideWrite, touchCompany, touchStamps, whyNothing, wideGo, wideLocks, type WideRefusal, type WideRoleActor } from "./wide-roles-sql";
import { WIDE_ROLE_CAP } from "./wide-roles-text";

export type AddWideRoleInput = { name: string; below: LadderRef; switches: Switch[] };
export type AddWideRoleOutcome = { status: "added"; id: string; name: string; stores: number } | WideRefusal;

type Plan = { company: { rank: number; ranks: { id: string; rank: number }[] }; stores: { store_id: string; id: string; rank: number }[] };

/**
 * `seen` is the read the page was built from; a test passes an old one to prove the pins hold. Left out, the write
 * reads the company itself just before planning, so only what changed in between can make it stale.
 */
export async function addWideRole(companyId: string, actor: WideRoleActor, input: AddWideRoleInput, seen?: CompanyLadderRead): Promise<AddWideRoleOutcome> {
  if (!mayManageWide(actor)) return { status: "forbidden" };
  const checked = checkName(input.name);
  if (!checked.ok) return { status: checked.status };
  const read = seen ?? (await readCompanyLadder(companyId));
  if (!read) return { status: "gone" };
  const companyRank = companyRankBelow(companyLadder(read.definitions), input.below);
  if (companyRank.status !== "placed" && companyRank.status !== "full") return { status: "gone" };
  if (companyRank.status !== "placed" || read.definitions.length >= WIDE_ROLE_CAP) return { status: "full" };
  if (read.definitions.some((d) => sameName(d.name, checked.name))) return { status: "taken", store: null };
  const clash = read.stores.find((s) => s.roles.some((r) => sameName(r.name, checked.name)));
  if (clash) return { status: "taken", store: clash.name };
  if (isBuiltinName(checked.name)) return { status: "taken", store: null };
  const switches = [...withLockedSwitches(input.switches, null)];
  const { rank, storeSwitches } = companyRole(actor.role);
  if (!canGrant({ rank, switches: new Set(storeSwitches) }, switches)) return { status: "grant" };

  const plan: Plan = { company: { rank: companyRank.rank, ranks: companyRank.ranks }, stores: [] };
  for (const store of read.stores) {
    const placed = placeCopyBelow(store, input.below);
    if (placed.status !== "placed") return { status: "stale" };
    const ranks = new Map(placed.ranks.map((r) => [r.id, r.rank]));
    const problem = nestingProblem([
      ...store.roles.map((r) => ({ id: r.id, name: r.name, rank: ranks.get(r.id)!, switches: r.switches, was: r.switches })),
      { id: NEW_WIDE_ROLE_ID, name: checked.name, rank: placed.rank, switches },
    ]);
    if (problem) return { status: "nesting", store: store.name, problem };
    plan.stores.push(...placed.ranks.map((r) => ({ store_id: store.id, ...r })), { store_id: store.id, id: NEW_WIDE_ROLE_ID, rank: placed.rank });
  }
  // The new role's rank may have renumbered its neighbours on the company scale: check the order the write saves.
  const renumbered = new Map(companyRank.ranks.map((r) => [r.id, r.rank]));
  const future = defaultStoreProblem([
    ...read.definitions.map((d) => ({ ...d, rank: renumbered.get(d.id) ?? d.rank })),
    { id: NEW_WIDE_ROLE_ID, name: checked.name, rank: companyRank.rank, switches },
  ]);
  if (future) return { status: "nesting", store: null, problem: future };
  return insertWideRole(companyId, actor, read, plan, checked.name, switches);
}

/** The add itself, after the checks. */
async function insertWideRole(companyId: string, actor: WideRoleActor, read: CompanyLadderRead, plan: Plan, name: string, switches: Switch[]): Promise<AddWideRoleOutcome> {
  const twoFactor = requiresTwoFactorByDefault(switches);
  const done = await runWideWrite(sql`
    with ${wideLocks(companyId)},
    ${companyPins(read)},
    plan as materialized (select * from jsonb_to_recordset(${JSON.stringify(plan.stores)}::jsonb) as p(store_id text, id text, rank int)),
    final as materialized (
      select l.store_id, l.id, l.name, p.rank, l.switches, l.switches as was from locked l join plan p on p.id = l.id and p.store_id = l.store_id
      union all select p.store_id, ${NEW_WIDE_ROLE_ID}::text, ${name}::text, p.rank, ${textArray(switches)}, null::text[] from plan p where p.id = ${NEW_WIDE_ROLE_ID}),
    ${nestingBadByStore},
    ${wideGo(companyId, actor)},
    ${touchCompany(companyId)},
    company_moved as (
      update company_wide_roles w set rank = c.rank from jsonb_to_recordset(${JSON.stringify(plan.company.ranks)}::jsonb) as c(id text, rank int)
      where w.id = c.id and w.company_id = ${companyId} and (select ok from go) returning w.id),
    def as (
      insert into company_wide_roles (company_id, name, rank, switches, requires_two_factor)
      select ${companyId}::text, ${name}::text, ${plan.company.rank}::int, ${textArray(switches)}, ${twoFactor}::boolean where (select ok from go) returning id, name),
    moved as (
      update role_definitions r set rank = p.rank from plan p
      where r.id = p.id and r.store_id = p.store_id and r.rank <> p.rank and (select ok from go) returning r.id),
    copies as (
      insert into role_definitions (store_id, name, rank, switches, requires_two_factor, company_role_id)
      select p.store_id, ${name}::text, p.rank, ${textArray(switches)}, ${twoFactor}::boolean, d.id from plan p cross join def d where p.id = ${NEW_WIDE_ROLE_ID} returning id, store_id),
    ${touchStamps("copies")},
    store_log as (${logStores(actor, "wide_role_created", "copies", sql`jsonb_build_object('role', ${name}::text)`)}),
    company_log as (${logCompanyEvent(companyId, actor, "wide_role_created", "def", sql`jsonb_build_object('role', r.name, 'stores', (select count(*) from copies))`)})
    select (select id from def) as id, (select count(*)::int from copies) as copies`);
  if (isWideRefusal(done)) return done;
  const id = done.rows[0]?.id;
  return typeof id === "string" ? { status: "added", id, name, stores: Number(done.rows[0].copies) } : { status: await whyNothing(companyId, actor) };
}
