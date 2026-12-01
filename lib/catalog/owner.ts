// Who edits the catalog from a store's screens (0.7.4 spec §12.2): a standalone store's `products.edit` holder
// edits its own catalog, and in a company store only a `company.catalog` holder of that company does. Store
// staff of a company store get null and write nothing. The store id and company come from the session.

import "server-only";

import { catalogIdFor } from "@/lib/db/with-catalog";

import { catalogEditableFromStore, companyOfStoreCatalog } from "./store-kind";

/** The catalog this person may write styles, sizes and colorways into from this store, or null. */
export async function editableCatalogId(storeId: string, company: { id: string; switches: readonly string[] } | null): Promise<string | null> {
  if ((await companyOfStoreCatalog(storeId)) === null) return catalogIdFor(storeId);
  return catalogEditableFromStore(storeId, company);
}
