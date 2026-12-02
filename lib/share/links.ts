// Making, listing and turning off public share links (spec 0.7.6 §3, §4.1, §4.4). Every statement runs through
// `withStore`, so row-level security applies; the planogram's store comes from requireMember() (the actions, P6).
// The caps (5 active per planogram, 50 per store) are in the insert's WHERE, and an advisory lock first in the batch
// serializes two makers in one store, so racing calls cannot both pass the count (P0 finding 4).

import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { planogramShareLinks as links } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

import { hashToken, makeToken } from "./token";

export const PLANOGRAM_CAP = 5;
export const STORE_CAP = 50;
export const LINK_DAYS = [1, 7, 30] as const;
export type LinkDays = (typeof LINK_DAYS)[number];

export type MadeLink = { id: string; /** Shown once; only its hash is stored. */ token: string; expiresAt: Date };
export type MakeReply = { status: "made"; link: MadeLink } | { status: "planogram-cap" | "store-cap" | "not-published" };

const activeNow = sql`turned_off_at is null and expires_at > now()`;

export async function makeShareLink(storeId: string, planogramId: string, opts: { by: { id: string | null; name: string }; days: LinkDays }): Promise<MakeReply> {
  const token = makeToken();
  const [, inserted] = await withStore(storeId, [
    db.execute(sql`select pg_advisory_xact_lock(hashtext(${"share-link:" + storeId}))`),
    db.execute<{ id: string; expires_at: Date | string }>(sql`
      insert into planogram_share_links (store_id, planogram_id, token_hash, created_by, created_by_name, expires_at)
      select ${storeId}, ${planogramId}::uuid, ${hashToken(token)}, ${opts.by.id}, ${opts.by.name}, now() + make_interval(days => ${opts.days}::int)
      where exists (select 1 from planograms p where p.store_id = ${storeId} and p.id = ${planogramId}::uuid and p.published_version is not null)
        and (select count(*) from planogram_share_links where store_id = ${storeId} and planogram_id = ${planogramId}::uuid and ${activeNow}) < ${PLANOGRAM_CAP}
        and (select count(*) from planogram_share_links where store_id = ${storeId} and ${activeNow}) < ${STORE_CAP}
      returning id, expires_at`),
  ] as const);
  const row = inserted.rows[0];
  if (row) return { status: "made", link: { id: row.id, token, expiresAt: new Date(row.expires_at) } };

  // Refused: say why (only for the reply; the insert above already decided).
  const [counts] = await withStore(storeId, [
    db.execute<{ published: boolean; planogram: number; store: number }>(sql`
      select exists (select 1 from planograms p where p.store_id = ${storeId} and p.id = ${planogramId}::uuid and p.published_version is not null) as published,
        (select count(*)::int from planogram_share_links where store_id = ${storeId} and planogram_id = ${planogramId}::uuid and ${activeNow}) as planogram,
        (select count(*)::int from planogram_share_links where store_id = ${storeId} and ${activeNow}) as store`),
  ] as const);
  const c = counts.rows[0];
  if (!c?.published) return { status: "not-published" };
  if (c.planogram >= PLANOGRAM_CAP) return { status: "planogram-cap" };
  return { status: c.store >= STORE_CAP ? "store-cap" : "planogram-cap" };
}

/** `already`: it was turned off before (the first turn-off's name and time stay). `missing`: no such link in this store. */
export async function turnOffShareLink(storeId: string, linkId: string, byName: string): Promise<"off" | "already" | "missing"> {
  const [turned, found] = await withStore(storeId, [
    db
      .update(links)
      .set({ turnedOffAt: sql`now()`, turnedOffByName: byName })
      .where(and(eq(links.storeId, storeId), eq(links.id, linkId), isNull(links.turnedOffAt)))
      .returning({ id: links.id }),
    db.select({ id: links.id }).from(links).where(and(eq(links.storeId, storeId), eq(links.id, linkId))),
  ] as const);
  if (turned.length > 0) return "off";
  return found.length > 0 ? "already" : "missing";
}

export type ShareLinkRow = {
  id: string;
  createdByName: string;
  createdAt: Date;
  expiresAt: Date;
  turnedOffAt: Date | null;
  turnedOffByName: string | null;
  lastOpenedAt: Date | null;
  openCount: number;
  active: boolean;
};

/** Active links, then ones that ended (turned off or expired) in the last 30 days; newest first. Never the hash. */
export async function shareLinks(storeId: string, planogramId: string, now: Date = new Date()): Promise<ShareLinkRow[]> {
  const nowTs = sql`${now.toISOString()}::timestamptz`;
  const [rows] = await withStore(storeId, [
    db
      .select({
        id: links.id,
        createdByName: links.createdByName,
        createdAt: links.createdAt,
        expiresAt: links.expiresAt,
        turnedOffAt: links.turnedOffAt,
        turnedOffByName: links.turnedOffByName,
        lastOpenedAt: links.lastOpenedAt,
        openCount: links.openCount,
        active: sql<boolean>`(${links.turnedOffAt} is null and ${links.expiresAt} > ${nowTs})`,
      })
      .from(links)
      .where(
        and(
          eq(links.storeId, storeId),
          eq(links.planogramId, planogramId),
          // Active, or ended (the earlier of turn-off and expiry) within the last 30 days.
          sql`((${links.turnedOffAt} is null and ${links.expiresAt} > ${nowTs}) or least(coalesce(${links.turnedOffAt}, ${links.expiresAt}), ${links.expiresAt}) > ${nowTs} - interval '30 days')`,
        ),
      )
      .orderBy(desc(links.createdAt), desc(links.id)),
  ] as const);
  return rows;
}
