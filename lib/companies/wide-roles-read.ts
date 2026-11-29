// What a company-wide role write plans from (spec 0.7.1d, 4.1): the company's own roles in rank order, its stores
// (paused ones too: their roles still exist and must stay in step) and every store's roles, with the stamps the
// statement pins itself to. Runs as the table owner, filtered by the company id by hand; the company comes from the
// actor's session. Reading order matters: the company stamp first, so a store added between the reads fails the
// write's pin instead of slipping past it (the statement's snapshot cannot see a store that commits while it waits).

import "server-only";

import { asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { companyWideRoles, roleDefinitions, storeProfiles } from "@/db/schema";
import { cleanSwitches, type Switch } from "@/lib/access/switches";

export type WideDefinition = { id: string; name: string; rank: number; switches: Switch[]; requiresTwoFactor: boolean; version: number };

/** A role of a store as stored; the shape `pins()` and `placeCopyBelow` read. `companyRoleId` is set on a copy. */
export type StoreRoleRow = { id: string; name: string; rank: number; builtin: string | null; version: number; switches: Switch[]; requiresTwoFactor: boolean; companyRoleId: string | null };

/** One company store: its roles in rank order and its Store Manager row's `updated_at` as text (the pin `readSnapshot` calls `stamp`). */
export type StoreLadder = { id: string; name: string; roles: StoreRoleRow[]; stamp: string | null };

export type CompanyLadderRead = {
  company: { id: string; name: string; stamp: string };
  definitions: WideDefinition[];
  stores: StoreLadder[];
};

/** Null when the company does not exist. */
export async function readCompanyLadder(companyId: string): Promise<CompanyLadderRead | null> {
  const head = await db.execute<{ name: string; stamp: string }>(sql`select name, updated_at::text as stamp from companies where id = ${companyId}`);
  if (head.rows.length === 0) return null;
  const [defs, storeRows] = await Promise.all([
    db.select().from(companyWideRoles).where(eq(companyWideRoles.companyId, companyId)).orderBy(asc(companyWideRoles.rank)),
    db
      .select({ id: storeProfiles.storeId, name: organization.name })
      .from(storeProfiles)
      .innerJoin(organization, eq(organization.id, storeProfiles.storeId))
      .where(eq(storeProfiles.companyId, companyId))
      .orderBy(asc(organization.name), asc(storeProfiles.storeId)),
  ]);
  // One query for every store's roles; the stamp text comes with the row so it is the one the statement compares.
  const roleRows =
    storeRows.length === 0
      ? []
      : await db
          .select({ row: roleDefinitions, stamp: sql<string>`${roleDefinitions.updatedAt}::text` })
          .from(roleDefinitions)
          .where(
            inArray(
              roleDefinitions.storeId,
              storeRows.map((s) => s.id),
            ),
          )
          .orderBy(asc(roleDefinitions.rank));
  return {
    company: { id: companyId, name: head.rows[0].name, stamp: head.rows[0].stamp },
    definitions: defs.map((d) => ({ id: d.id, name: d.name, rank: d.rank, switches: [...cleanSwitches(d.switches)], requiresTwoFactor: d.requiresTwoFactor, version: d.version })),
    stores: storeRows.map((s) => {
      const own = roleRows.filter((r) => r.row.storeId === s.id);
      return {
        id: s.id,
        name: s.name,
        stamp: own.find((r) => r.row.builtin === "store_manager")?.stamp ?? null,
        roles: own.map(({ row: r }) => ({
          id: r.id,
          name: r.name,
          rank: r.rank,
          builtin: r.builtin,
          version: r.version,
          switches: [...cleanSwitches(r.switches)],
          requiresTwoFactor: r.requiresTwoFactor,
          companyRoleId: r.companyRoleId,
        })),
      };
    }),
  };
}
