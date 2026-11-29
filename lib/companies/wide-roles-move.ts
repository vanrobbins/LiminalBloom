// Moving a company-wide role one place up or down (spec 0.7.1d, 4.4): ONE statement locks the company and every
// store's roles, pins them to what the person saw, re-places the copy in each store directly above (moving up) or
// below (moving down) the ladder role it passed, checks nesting per store, and logs. A store's own roles between
// keep their ranks and so end up on the other side. Never above Store Manager. Runs as the table owner, filtered by
// the company id by hand; the company and the actor come from the action's guard, never the browser.

import "server-only";

import { sql } from "drizzle-orm";

import { nestingProblem } from "@/lib/access/nesting";

import { logCompanyEvent } from "./events";
import { companyLadder, companyMove, sameLadderRef, type LadderRef } from "./wide-roles-ladder";
import { defaultStoreProblem } from "./wide-roles-default";
import { replaceCopy } from "./wide-roles-place";
import { readCompanyLadder, type CompanyLadderRead } from "./wide-roles-read";
import { companyPins, isWideRefusal, logStores, mayManageWide, nestingBadByStore, runWideWrite, touchCompany, touchStamps, whyNothing, wideGo, wideLocks, type WideRefusal, type WideRoleActor } from "./wide-roles-sql";

export type MoveWideOutcome = { status: "moved"; name: string; past: string; direction: "up" | "down"; stores: number } | { status: "top" | "bottom" } | WideRefusal;

type Plan = { company: { id: string; rank: number }[]; stores: { store_id: string; id: string; rank: number }[] };

/**
 * `neighbour` is the ladder role the person saw beside it; a different one is `stale`. `seen` is the read the page
 * was built from; a test passes an old one to prove the pins hold. Left out, the write reads the company itself.
 */
export async function moveWideRole(companyId: string, actor: WideRoleActor, roleId: string, direction: "up" | "down", neighbour: LadderRef, seen?: CompanyLadderRead): Promise<MoveWideOutcome> {
  if (!mayManageWide(actor)) return { status: "forbidden" };
  const read = seen ?? (await readCompanyLadder(companyId));
  if (!read) return { status: "gone" };
  const ladder = companyLadder(read.definitions);
  const move = companyMove(ladder, roleId, direction);
  if (move.status !== "moved") return { status: move.status };
  if (!sameLadderRef(move.neighbour, neighbour)) return { status: "stale" };
  const past = ladder.find((e) => sameLadderRef(e, move.neighbour))!.name;
  const name = read.definitions.find((d) => d.id === roleId)!.name;

  const plan: Plan = { company: [{ id: roleId, rank: move.rank }, ...move.ranks], stores: [] };
  for (const store of read.stores) {
    const placed = replaceCopy(store, roleId, move.neighbour, direction);
    if (placed.status !== "placed") return { status: placed.status === "top" ? "top" : "stale" };
    const copy = store.roles.find((r) => r.companyRoleId === roleId)!;
    const ranks = new Map([...placed.ranks, { id: copy.id, rank: placed.rank }].map((r) => [r.id, r.rank]));
    // The copy has no baseline: every pair it is in is checked, which covers every pair whose order changed.
    const problem = nestingProblem(store.roles.map((r) => ({ id: r.id, name: r.name, rank: ranks.get(r.id)!, switches: r.switches, ...(r.id === copy.id ? {} : { was: r.switches }) })));
    if (problem) return { status: "nesting", store: store.name, problem };
    plan.stores.push(...[...ranks].map(([id, rank]) => ({ store_id: store.id, id, rank })));
  }
  const ranks = new Map(plan.company.map((c) => [c.id, c.rank]));
  const future = defaultStoreProblem(read.definitions.map((d) => ({ ...d, rank: ranks.get(d.id) ?? d.rank })));
  if (future) return { status: "nesting", store: null, problem: future };
  return applyMove(companyId, actor, read, plan, roleId, name, past, move.neighbour, direction);
}

/** The move itself, after the checks. */
async function applyMove(companyId: string, actor: WideRoleActor, read: CompanyLadderRead, plan: Plan, roleId: string, name: string, past: string, neighbour: LadderRef, direction: "up" | "down"): Promise<MoveWideOutcome> {
  const passed = neighbour.kind === "builtin" ? sql`n.builtin = ${neighbour.key}` : sql`n.company_role_id = ${neighbour.id}`;
  const done = await runWideWrite(sql`
    with ${wideLocks(companyId)},
    ${companyPins(read)},
    plan as materialized (select * from jsonb_to_recordset(${JSON.stringify(plan.stores)}::jsonb) as p(store_id text, id text, rank int)),
    final as materialized (
      select l.store_id, l.id, l.name, p.rank, l.switches, case when l.company_role_id = ${roleId} then null::text[] else l.switches end as was
      from locked l join plan p on p.id = l.id and p.store_id = l.store_id),
    ${nestingBadByStore},
    ${wideGo(companyId, actor, sql`(select count(*) from plan) = (select count(*) from locked) and exists (select 1 from defs where id = ${roleId})`)},
    ${touchCompany(companyId)},
    company_moved as (
      update company_wide_roles w set rank = c.rank from jsonb_to_recordset(${JSON.stringify(plan.company)}::jsonb) as c(id text, rank int)
      where w.id = c.id and w.company_id = ${companyId} and (select ok from go) returning w.id),
    moved as (
      update role_definitions r set rank = p.rank from plan p
      where r.id = p.id and r.store_id = p.store_id and r.rank <> p.rank and (select ok from go) returning r.id),
    copies as materialized (
      select l.store_id, l.name as role, (select n.name from locked n where n.store_id = l.store_id and ${passed}) as past
      from locked l where l.company_role_id = ${roleId} and (select ok from go)),
    ${touchStamps("copies")},
    store_log as (${logStores(actor, "wide_role_moved", "copies", sql`jsonb_build_object('role', r.role, 'past', r.past, 'direction', ${direction}::text)`)}),
    moved_def as (select ${name}::text as role, ${past}::text as past from company_moved limit 1),
    company_log as (${logCompanyEvent(companyId, actor, "wide_role_moved", "moved_def", sql`jsonb_build_object('role', r.role, 'past', r.past, 'direction', ${direction}::text, 'stores', (select count(*) from copies))`)})
    select (select count(*)::int from company_moved) as moved, (select count(*)::int from copies) as stores`);
  if (isWideRefusal(done)) return done;
  return Number(done.rows[0]?.moved) > 0 ? { status: "moved", name, past, direction, stores: Number(done.rows[0].stores) } : { status: await whyNothing(companyId, actor) };
}
