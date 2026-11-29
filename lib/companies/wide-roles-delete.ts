// Deleting a company-wide role (spec 0.7.1d, 4.5), as the store editor's delete does for one store, across all of
// them. When people or pending invitations hold any copy, they move to the chosen target in the SAME statement:
// each store's own row for it (a built-in found by `builtin`, another company-wide role's copy by
// `company_role_id`, so a store that renamed Sales Associate still gets its own). The statement locks, pins (the
// total count the person saw too), moves members and pending invitations, unlinks old invitations, deletes every
// copy and then the definition (the no-action foreign key passes at statement end), and logs.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { companyRole, isSyntheticRoleId } from "@/lib/access/company-roles";

import { logCompanyEvent } from "./events";
import { companyLadder, sameLadderRef, type LadderRef } from "./wide-roles-ladder";
import { readCompanyLadder, type CompanyLadderRead } from "./wide-roles-read";
import { companyPins, isWideRefusal, logStores, mayManageWide, noNesting, runWideWrite, touchCompany, touchStamps, whyNothing, wideGo, wideLocks, type WideRefusal, type WideRoleActor } from "./wide-roles-sql";

export type StoreHolders = { id: string; name: string; people: number; invitations: number };
/** What the delete dialog shows: every store with a copy, and the totals (`total` is the count the write is pinned to). */
export type WideDeleteCounts = { stores: StoreHolders[]; people: number; invitations: number; total: number };
export type DeleteWideOutcome = { status: "deleted"; name: string; people: number; invitations: number; stores: number; movedTo: string | null } | WideRefusal;

/** Members and pending invitations (expired ones included, as People shows them) holding each copy of the role. */
export async function readWideDeleteCounts(companyId: string, roleId: string): Promise<WideDeleteCounts> {
  const { rows } = await db.execute<{ id: string; name: string; people: number; invitations: number }>(sql`
    select c.store_id as id, o.name,
      (select count(*)::int from member m where m.organization_id = c.store_id and m.role_id = c.id) as people,
      (select count(*)::int from invitation i where i.organization_id = c.store_id and i.role_id = c.id and i.status = 'pending') as invitations
    from role_definitions c
      join store_profiles sp on sp.store_id = c.store_id and sp.company_id = ${companyId}
      join organization o on o.id = c.store_id
    where c.company_role_id = ${roleId}
    order by o.name, c.store_id`);
  const stores = rows.map((r) => ({ id: r.id, name: r.name, people: Number(r.people), invitations: Number(r.invitations) }));
  const people = stores.reduce((n, s) => n + s.people, 0);
  const invitations = stores.reduce((n, s) => n + s.invitations, 0);
  return { stores, people, invitations, total: people + invitations };
}

/**
 * `moveTo` is required when anyone holds the role (`seenCount` above 0), and must be a ladder role other than this one.
 * `seenCount` is the dialog's total: if people joined or left since, the write is `stale`. `seen` is the read the page
 * was built from; a test passes an old one to prove the pins hold.
 */
export async function deleteWideRole(companyId: string, actor: WideRoleActor, roleId: string, moveTo: LadderRef | null, seenCount: number, seen?: CompanyLadderRead): Promise<DeleteWideOutcome> {
  if (!mayManageWide(actor)) return { status: "forbidden" };
  if (isSyntheticRoleId(roleId) || !Number.isInteger(seenCount) || seenCount < 0) return { status: "invalid" };
  const read = seen ?? (await readCompanyLadder(companyId));
  if (!read) return { status: "gone" };
  const def = read.definitions.find((d) => d.id === roleId);
  if (!def) return { status: "gone" };
  const target = moveTo && companyLadder(read.definitions).find((e) => sameLadderRef(e, moveTo));
  if (moveTo && (!target || (moveTo.kind === "company" && moveTo.id === roleId))) return { status: "invalid" };
  if (moveTo === null && seenCount > 0) return { status: "invalid" };
  return applyDelete(companyId, actor, read, roleId, def.name, moveTo, target ? target.name : null, seenCount);
}

async function applyDelete(companyId: string, actor: WideRoleActor, read: CompanyLadderRead, roleId: string, name: string, moveTo: LadderRef | null, movedTo: string | null, seenCount: number): Promise<DeleteWideOutcome> {
  // Company people outrank every store role, so the rank check is that the target's row sits below the actor.
  const actorRank = companyRole(actor.role).rank;
  const wanted = moveTo === null ? sql`false` : moveTo.kind === "builtin" ? sql`l.builtin = ${moveTo.key}` : sql`l.company_role_id = ${moveTo.id}`;
  const done = await runWideWrite(sql`
    with ${wideLocks(companyId)},
    ${companyPins(read)},
    copies as materialized (select l.id, l.store_id, l.name from locked l where l.company_role_id = ${roleId}),
    target as materialized (
      select l.store_id, l.id, l.name from locked l
      where ${wanted} and l.id <> all (select id from copies) and l.rank > ${actorRank}::int and l.store_id in (select store_id from copies)),
    counts as materialized (
      select (select count(*) from member m join copies c on m.organization_id = c.store_id and m.role_id = c.id)
           + (select count(*) from invitation i join copies c on i.organization_id = c.store_id and i.role_id = c.id and i.status = 'pending') as total),
    ${noNesting},
    ${wideGo(companyId, actor, sql`exists (select 1 from defs where id = ${roleId}) and (select total from counts) = ${seenCount}::int and (${moveTo === null}::boolean or (select count(*) from target) = (select count(*) from copies))`)},
    ${touchCompany(companyId)},
    moved_members as (
      update member m set role_id = t.id from copies c join target t on t.store_id = c.store_id, "user" u
      where m.organization_id = c.store_id and m.role_id = c.id and u.id = m.user_id and (select ok from go)
      returning m.id as member_id, u.name as person, c.store_id, c.name as from_name, t.name as to_name),
    moved_invites as (
      update invitation i set role_id = t.id from copies c join target t on t.store_id = c.store_id
      where i.organization_id = c.store_id and i.role_id = c.id and i.status = 'pending' and (select ok from go)
      returning i.id, c.store_id),
    -- A declined invitation moves with the pending ones (so it does not read "No role"), but is not counted: the dialog's count is pending only.
    moved_declined as (
      update invitation i set role_id = t.id from copies c join target t on t.store_id = c.store_id
      where i.organization_id = c.store_id and i.role_id = c.id and i.status = 'rejected' and (select ok from go)
      returning i.id),
    unlinked as (
      update invitation i set role_id = null from copies c
      where i.organization_id = c.store_id and i.role_id = c.id and i.status <> 'pending'
        and (i.status <> 'rejected' or not exists (select 1 from target t where t.store_id = c.store_id)) and (select ok from go)
      returning i.id),
    deleted_copies as (
      delete from role_definitions r using copies c where r.id = c.id and (select ok from go)
      returning r.id, r.store_id, r.name as role,
        (select count(*) from moved_members mm where mm.store_id = r.store_id) as people,
        (select count(*) from moved_invites mi where mi.store_id = r.store_id) as invitations,
        (select t.name from target t where t.store_id = r.store_id) as moved_to),
    deleted_def as (delete from company_wide_roles w where w.id = ${roleId} and w.company_id = ${companyId} and (select ok from go) returning w.id, w.name),
    ${touchStamps("deleted_copies")},
    member_log as (${logStores(actor, "member_role_changed", "moved_members", sql`jsonb_build_object('person', r.person, 'from', r.from_name, 'to', r.to_name, 'memberId', r.member_id)`)}),
    store_log as (${logStores(actor, "wide_role_deleted", "deleted_copies", sql`jsonb_build_object('role', r.role, 'movedTo', r.moved_to, 'people', r.people, 'invitations', r.invitations)`)}),
    company_log as (${logCompanyEvent(companyId, actor, "wide_role_deleted", "deleted_def", sql`jsonb_build_object('role', r.name, 'movedTo', ${movedTo}::text, 'people', (select count(*) from moved_members), 'invitations', (select count(*) from moved_invites), 'stores', (select count(*) from deleted_copies))`)})
    select (select count(*)::int from deleted_def) as deleted, (select count(*)::int from moved_members) as people,
      (select count(*)::int from moved_invites) as invitations, (select count(*)::int from deleted_copies) as stores`);
  if (isWideRefusal(done)) return done;
  const row = done.rows[0];
  if (Number(row?.deleted) !== 1) return { status: await whyNothing(companyId, actor) };
  return { status: "deleted", name, people: Number(row.people), invitations: Number(row.invitations), stores: Number(row.stores), movedTo };
}
