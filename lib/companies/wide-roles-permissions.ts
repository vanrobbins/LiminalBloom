// Changing what company-wide roles can do (spec 0.7.1d, 4.3): the staged batch the company screen saves after its
// summary. ONE statement, as the store editor's: it locks the company and every store's roles, pins the batch to the
// versions the person saw, refuses if the FINAL state would not nest in ANY store, and writes each definition and all
// its copies with one store event per copy. All or nothing.

import "server-only";

import { sql } from "drizzle-orm";

import { isSyntheticRoleId } from "@/lib/access/company-roles";
import { nestingProblem } from "@/lib/access/nesting";
import { canGrant } from "@/lib/access/rank";
import { withLockedSwitches } from "@/lib/access/roles";
import { companyRole } from "@/lib/access/company-roles";
import { SWITCHES, type Switch } from "@/lib/access/switches";

import { logCompanyEvent } from "./events";
import { defaultStoreProblem } from "./wide-roles-default";
import { readCompanyLadder, type CompanyLadderRead } from "./wide-roles-read";
import { companyPins, isWideRefusal, logStores, mayManageWide, nestingBadByStore, runWideWrite, touchCompany, whyNothing, wideGo, wideLocks, type WideRefusal, type WideRoleActor } from "./wide-roles-sql";

export type WideSwitchEdit = { roleId: string; version: number; switches: Switch[] };
export type SaveWideOutcome = { status: "saved"; roles: number; stores: number } | WideRefusal;

const symmetric = (a: readonly Switch[], b: readonly Switch[]) => SWITCHES.filter((s) => a.includes(s) !== b.includes(s));

export async function saveWideSwitches(companyId: string, actor: WideRoleActor, edits: WideSwitchEdit[], seen?: CompanyLadderRead): Promise<SaveWideOutcome> {
  if (!mayManageWide(actor)) return { status: "forbidden" };
  if (edits.length === 0 || new Set(edits.map((e) => e.roleId)).size !== edits.length || edits.some((e) => isSyntheticRoleId(e.roleId))) return { status: "invalid" };
  const read = seen ?? (await readCompanyLadder(companyId));
  if (!read) return { status: "gone" };
  const planned: { id: string; version: number; was: Switch[]; next: Switch[] }[] = [];
  for (const e of edits) {
    const def = read.definitions.find((d) => d.id === e.roleId);
    if (!def) return { status: "gone" };
    if (def.version !== e.version) return { status: "stale" };
    const next = [...withLockedSwitches(e.switches, null)];
    if (symmetric(def.switches, next).length > 0) planned.push({ id: def.id, version: def.version, was: def.switches, next });
  }
  if (planned.length === 0) return { status: "invalid" };
  // Turning a permission off needs it as much as turning it on: nothing you can't undo.
  const { rank, storeSwitches } = companyRole(actor.role);
  if (!canGrant({ rank, switches: new Set(storeSwitches) }, planned.flatMap((p) => symmetric(p.was, p.next)))) return { status: "grant" };
  for (const store of read.stores) {
    const problem = nestingProblem(
      store.roles.map((r) => ({ id: r.id, name: r.name, rank: r.rank, switches: planned.find((p) => p.id === r.companyRoleId)?.next ?? r.switches, was: r.switches })),
    );
    if (problem) return { status: "nesting", store: store.name, problem };
  }
  const future = defaultStoreProblem(read.definitions.map((d) => ({ ...d, switches: planned.find((p) => p.id === d.id)?.next ?? d.switches })));
  if (future) return { status: "nesting", store: null, problem: future };
  return applyWideSwitches(companyId, actor, read, planned);
}

async function applyWideSwitches(companyId: string, actor: WideRoleActor, read: CompanyLadderRead, planned: { id: string; version: number; next: Switch[] }[]): Promise<SaveWideOutcome> {
  const json = JSON.stringify(planned.map((p) => ({ id: p.id, version: p.version, switches: p.next })));
  const done = await runWideWrite(sql`
    with ${wideLocks(companyId)},
    ${companyPins(read)},
    changes as materialized (
      select c.id, c.version, array(select jsonb_array_elements_text(c.switches)) as switches
      from jsonb_to_recordset(${json}::jsonb) as c(id text, version int, switches jsonb)),
    final as materialized (
      select l.store_id, l.id, l.name, l.rank, coalesce(c.switches, l.switches) as switches, l.switches as was
      from locked l left join changes c on c.id = l.company_role_id),
    ${nestingBadByStore},
    ${wideGo(companyId, actor, sql`(select count(*) from changes c join defs d on d.id = c.id and d.version = c.version) = (select count(*) from changes)`)},
    ${touchCompany(companyId)},
    updated as (
      update company_wide_roles w set switches = c.switches, version = w.version + 1, updated_at = now(),
        -- A role that newly gains a people or roles permission starts requiring two-factor (security first); a save never turns it off.
        requires_two_factor = w.requires_two_factor or exists (
          select 1 from unnest(c.switches) x where x in ('people.manage', 'roles.manage') and x <> all (w.switches))
      from changes c
      where w.id = c.id and w.company_id = ${companyId} and w.version = c.version and (select ok from go)
      returning w.id, w.name as role, w.switches as new_switches, w.requires_two_factor, (select d.switches from defs d where d.id = w.id) as old_switches),
    copies as (
      update role_definitions r set switches = u.new_switches, requires_two_factor = u.requires_two_factor, version = r.version + 1, updated_at = now()
      from updated u
      where r.company_role_id = u.id and r.store_id in (select store_id from locked)
      returning r.store_id, r.name as role, u.old_switches, u.new_switches),
    store_log as (${logStores(actor, "wide_role_switches_changed", "copies", sql`jsonb_build_object('role', r.role,
      'added', coalesce((select jsonb_agg(x) from unnest(r.new_switches) x where x <> all (r.old_switches)), '[]'::jsonb),
      'removed', coalesce((select jsonb_agg(x) from unnest(r.old_switches) x where x <> all (r.new_switches)), '[]'::jsonb))`)}),
    company_log as (${logCompanyEvent(companyId, actor, "wide_role_switches_changed", "updated", sql`jsonb_build_object('role', r.role,
      'added', coalesce((select jsonb_agg(x) from unnest(r.new_switches) x where x <> all (r.old_switches)), '[]'::jsonb),
      'removed', coalesce((select jsonb_agg(x) from unnest(r.old_switches) x where x <> all (r.new_switches)), '[]'::jsonb))`)})
    select (select count(*)::int from updated) as roles, (select count(distinct store_id)::int from copies) as stores`);
  if (isWideRefusal(done)) return done;
  return Number(done.rows[0]?.roles) === planned.length ? { status: "saved", roles: planned.length, stores: Number(done.rows[0].stores) } : { status: await whyNothing(companyId, actor) };
}
