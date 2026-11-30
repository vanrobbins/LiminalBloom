// Is a store's catalog a company's? (0.7.3 spec §2.1). A standalone store's catalog is its own; a company
// store reads its company's, which only the company edits. The store id comes from the session, never a request.

import "server-only";

import { eq } from "drizzle-orm";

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
