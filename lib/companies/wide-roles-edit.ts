// Renaming a company-wide role and turning its two-factor rule on or off (spec 0.7.1d, 4.3). Each is ONE statement:
// it locks the company and every store's roles, pins them (and the definition's version) to what the person saw,
// updates the definition and every copy (`where company_role_id = $id`), and logs a company event and one store
// event per store. A copy's version moves too, so a store editor open on it goes stale. Permissions: wide-roles-permissions.ts.

import "server-only";

import { sql } from "drizzle-orm";

import { checkName, sameName } from "@/lib/access/roles-write";

import { logCompanyEvent } from "./events";
import { isBuiltinName } from "./wide-roles-default";
import { readCompanyLadder, type CompanyLadderRead } from "./wide-roles-read";
import { companyPins, isWideRefusal, logStores, mayManageWide, noNesting, runWideWrite, touchCompany, whyNothing, wideGo, wideLocks, type WideRefusal, type WideRoleActor } from "./wide-roles-sql";

export type RenameWideOutcome = { status: "renamed"; from: string; to: string; stores: number } | WideRefusal;
export type TwoFactorWideOutcome = { status: "set"; name: string; on: boolean; stores: number; people: number } | WideRefusal;

/** `seen` is the read the page was built from (a test passes an old one); left out, the write reads the company itself. */
export async function renameWideRole(companyId: string, actor: WideRoleActor, roleId: string, version: number, rawName: string, seen?: CompanyLadderRead): Promise<RenameWideOutcome> {
  if (!mayManageWide(actor)) return { status: "forbidden" };
  const checked = checkName(rawName);
  if (!checked.ok) return { status: checked.status };
  const read = seen ?? (await readCompanyLadder(companyId));
  const def = read?.definitions.find((d) => d.id === roleId);
  if (!read || !def) return { status: "gone" };
  if (def.version !== version) return { status: "stale" };
  if (def.name === checked.name) return { status: "invalid" };
  if (read.definitions.some((d) => d.id !== roleId && sameName(d.name, checked.name))) return { status: "taken", store: null };
  const clash = read.stores.find((s) => s.roles.some((r) => r.companyRoleId !== roleId && sameName(r.name, checked.name)));
  if (clash) return { status: "taken", store: clash.name };
  if (isBuiltinName(checked.name)) return { status: "taken", store: null };

  const name = checked.name;
  const done = await runWideWrite(sql`
    with ${wideLocks(companyId)},
    ${companyPins(read)},
    ${noNesting},
    ${wideGo(companyId, actor, sql`(select count(*) from defs where id = ${roleId} and version = ${version}) = 1`)},
    ${touchCompany(companyId)},
    renamed as (
      update company_wide_roles w set name = ${name}::text, version = w.version + 1, updated_at = now()
      from company_wide_roles old
      where w.id = ${roleId} and w.company_id = ${companyId} and w.version = ${version} and old.id = w.id and (select ok from go)
      returning w.id, old.name as old_name, w.name as new_name, w.name as role),
    copies as (
      update role_definitions r set name = ${name}::text, version = r.version + 1, updated_at = now()
      where r.company_role_id = ${roleId} and r.store_id in (select store_id from locked) and exists (select 1 from renamed) returning r.store_id),
    store_log as (${logStores(actor, "wide_role_renamed", "copies", sql`jsonb_build_object('from', (select old_name from renamed), 'to', ${name}::text, 'role', ${name}::text)`)}),
    company_log as (${logCompanyEvent(companyId, actor, "wide_role_renamed", "renamed", sql`jsonb_build_object('from', r.old_name, 'to', r.new_name, 'role', r.new_name)`)})
    select (select count(*)::int from renamed) as renamed, (select count(*)::int from copies) as copies`);
  if (isWideRefusal(done)) return done;
  return Number(done.rows[0]?.renamed) === 1 ? { status: "renamed", from: def.name, to: name, stores: Number(done.rows[0].copies) } : { status: await whyNothing(companyId, actor) };
}

/** Turning it on signs the role's people out until they set up two-factor; `people` is how many hold a copy, across stores. */
export async function setWideTwoFactor(companyId: string, actor: WideRoleActor, roleId: string, version: number, on: boolean, seen?: CompanyLadderRead): Promise<TwoFactorWideOutcome> {
  if (!mayManageWide(actor)) return { status: "forbidden" };
  const read = seen ?? (await readCompanyLadder(companyId));
  const def = read?.definitions.find((d) => d.id === roleId);
  if (!read || !def) return { status: "gone" };
  if (def.version !== version) return { status: "stale" };
  if (def.requiresTwoFactor === on) return { status: "invalid" };

  const done = await runWideWrite(sql`
    with ${wideLocks(companyId)},
    ${companyPins(read)},
    ${noNesting},
    ${wideGo(companyId, actor, sql`(select count(*) from defs where id = ${roleId} and version = ${version} and requires_two_factor <> ${on}) = 1`)},
    ${touchCompany(companyId)},
    changed as (
      update company_wide_roles w set requires_two_factor = ${on}::boolean, version = w.version + 1, updated_at = now()
      where w.id = ${roleId} and w.company_id = ${companyId} and w.version = ${version} and (select ok from go) returning w.id, w.name as role),
    copies as (
      update role_definitions r set requires_two_factor = ${on}::boolean, version = r.version + 1, updated_at = now()
      where r.company_role_id = ${roleId} and r.store_id in (select store_id from locked) and exists (select 1 from changed) returning r.id, r.store_id, r.name as role),
    store_log as (${logStores(actor, "wide_role_two_factor_changed", "copies", sql`jsonb_build_object('role', r.role, 'on', ${on}::boolean)`)}),
    company_log as (${logCompanyEvent(companyId, actor, "wide_role_two_factor_changed", "changed", sql`jsonb_build_object('role', r.role, 'on', ${on}::boolean)`)})
    select (select count(*)::int from changed) as changed, (select count(*)::int from copies) as copies,
      (select count(*)::int from member m where m.role_id in (select id from copies)) as people`);
  if (isWideRefusal(done)) return done;
  const row = done.rows[0];
  return Number(row?.changed) === 1 ? { status: "set", name: def.name, on, stores: Number(row.copies), people: Number(row.people) } : { status: await whyNothing(companyId, actor) };
}
