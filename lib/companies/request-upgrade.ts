// Asking to make a standalone store a company (0.8.10 spec §5.1): a `company_requests` row of kind `upgrade` naming the store. ONE
// insert statement that holds every rule, so the check and the row are one: the store is standalone, the requester is its top role
// (the built-in Store Manager) and owns no company, and no other member of the store is in another company (`inOtherCompany`, here and
// again when the request is approved) and the store is not paused (a pause cuts off its catalog; an upgrade would hand it to the owner). The one-pending rules are the table's partial uniques (per requester, per store). Runs as the owner.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

import { inOtherCompany } from "./one-company";
import { cleanCompanyName } from "./request-rules";

type Row = Record<string, unknown>;

/** Names listed in a refusal; the rest are counted. */
export const MEMBER_NAMES_SHOWN = 3;

/** Why a store cannot be upgraded by this person now; null when it can. */
export type UpgradeBlock = { reason: "store-gone" | "paused" | "two-factor" | "not-top" | "owner" } | { reason: "member-elsewhere"; names: string[]; more: number };

export type UpgradeSendOutcome = { status: "done"; id: string } | { status: "invalid-name" | "pending" } | ({ status: "refused" } & UpgradeBlock);

const standalone = (storeId: string) => sql`exists (select 1 from organization o where o.id = ${storeId}) and not exists (select 1 from store_profiles sp where sp.store_id = ${storeId})`;
const paused = (storeId: string) => sql`exists (select 1 from store_suspensions ss where ss.store_id = ${storeId})`;
const topRole = (storeId: string, userId: string) => sql`exists (select 1 from member m join role_definitions rd on rd.store_id = m.organization_id and rd.id = m.role_id where m.organization_id = ${storeId} and m.user_id = ${userId} and rd.builtin = 'store_manager')`;
const owns = (userId: string) => sql`exists (select 1 from companies where owner_user_id = ${userId})`;
/** Members other than the requester who are in a company already. */
const elsewhere = (storeId: string, userId: string) => sql`select u.name from member m2 join "user" u on u.id = m2.user_id where m2.organization_id = ${storeId} and m2.user_id <> ${userId} and ${inOtherCompany(sql`m2.user_id`, sql`''::text`)} order by u.name, u.id`;

/** The first reason in the spec's order, read apart from any insert (the page shows it before a send, the send after a refusal). */
export async function upgradeBlock(userId: string, storeId: string): Promise<UpgradeBlock | null> {
  const { rows } = await db.execute<Row>(sql`select (${standalone(storeId)}) as ok, (${paused(storeId)}) as paused, (${topRole(storeId, userId)}) as top, (${owns(userId)}) as owns`);
  const r = rows[0];
  if (!r?.ok) return { reason: "store-gone" };
  if (r.paused) return { reason: "paused" };
  if (!r.top) return { reason: "not-top" };
  if (r.owns) return { reason: "owner" };
  const names = (await db.execute<Row>(elsewhere(storeId, userId))).rows.map((row) => String(row.name));
  return names.length > 0 ? { reason: "member-elsewhere", names: names.slice(0, MEMBER_NAMES_SHOWN), more: Math.max(0, names.length - MEMBER_NAMES_SHOWN) } : null;
}

/** For the page: the store's name (only to one of its own members) and why it cannot be upgraded now; null for a store the person is not in. */
export async function upgradeContext(userId: string, storeId: string): Promise<{ name: string; block: UpgradeBlock | null } | null> {
  const { rows } = await db.execute<Row>(sql`select o.name from organization o join member m on m.organization_id = o.id where o.id = ${storeId} and m.user_id = ${userId}`);
  if (!rows[0]) return null;
  return { name: String(rows[0].name), block: await upgradeBlock(userId, storeId) };
}

const PENDING_UNIQUES = ["company_requests_pending_unique", "company_requests_store_pending_unique"];

export async function sendUpgradeRequest(userId: string, storeId: string, rawName: unknown): Promise<UpgradeSendOutcome> {
  const name = cleanCompanyName(rawName);
  if (!name) return { status: "invalid-name" };
  try {
    const { rows } = await db.execute<Row>(sql`
      insert into company_requests (requester_id, company_name, kind, store_id, store_name)
      select ${userId}::text, ${name}::text, 'upgrade', o.id, o.name from organization o
      where o.id = ${storeId} and ${standalone(storeId)} and not ${paused(storeId)} and ${topRole(storeId, userId)} and not ${owns(userId)}
        and not exists (${elsewhere(storeId, userId)})
      returning id`);
    if (rows[0]) return { status: "done", id: String(rows[0].id) };
    const block = await upgradeBlock(userId, storeId);
    return block ? { status: "refused", ...block } : { status: "pending" };
  } catch (e) {
    const text = `${String(e)} ${String((e as { cause?: unknown }).cause)}`;
    if (PENDING_UNIQUES.some((name) => text.includes(name))) return { status: "pending" };
    throw e;
  }
}
