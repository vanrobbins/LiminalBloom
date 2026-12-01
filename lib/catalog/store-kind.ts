// Is a store's catalog a company's? (0.7.3 spec §2.1). A standalone store's catalog is its own; a company
// store reads its company's, which only the company edits. The store id comes from the session, never a request.

import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { catalogs, companies, storeCatalogs } from "@/db/schema";

/** The name of the company whose catalog the store reads, or null for a standalone store. */
export async function companyOfStoreCatalog(storeId: string): Promise<string | null> {
  const [row] = await db
    .select({ name: companies.name })
    .from(storeCatalogs)
    .innerJoin(catalogs, eq(catalogs.id, storeCatalogs.catalogId))
    .innerJoin(companies, eq(companies.id, catalogs.companyId))
    .where(eq(storeCatalogs.storeId, storeId));
  return row?.name ?? null;
}

/** What a company store sees where a standalone store would edit a definition (spec §4.1). */
export const setByCompanyText = (company: string) => `Set by ${company}.`;

/**
 * The catalog a person may edit from a company store's screens: the store's catalog when it is their company's
 * and they hold `company.catalog` (0.7.3 spec 3), else null. Both ids come from the session and the store's own
 * catalog row, never a request.
 */
export async function catalogEditableFromStore(storeId: string, company: { id: string; switches: readonly string[] } | null): Promise<string | null> {
  if (!company || !company.switches.includes("company.catalog")) return null;
  const [row] = await db
    .select({ id: catalogs.id })
    .from(storeCatalogs)
    .innerJoin(catalogs, eq(catalogs.id, storeCatalogs.catalogId))
    .where(and(eq(storeCatalogs.storeId, storeId), eq(catalogs.companyId, company.id)));
  return row?.id ?? null;
}
