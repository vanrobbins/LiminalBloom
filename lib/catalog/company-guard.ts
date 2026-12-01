// Who may read a company's catalog from /company/catalog (0.7.3 spec §3, §7). Editing and assigning hold
// company.catalog and company.assign, checked in their own actions. The company comes from the session
// (the company guard), and the catalog from the company, so a request can never name another company's catalog.

import "server-only";

import { requireCompanyPerson, type CompanyPerson } from "@/lib/companies/guard";
import { catalogIdForCompany } from "@/lib/db/with-catalog";

export type CatalogReader = { person: CompanyPerson; catalogId: string; regionId: string | null };

/** Any company person: reads the catalog. A regional manager's counts are out of their own region (`regionId`). */
export async function requireCatalogReader(): Promise<CatalogReader> {
  const person = await requireCompanyPerson();
  const { company } = person;
  // A regional manager with no region reads counts out of no stores ("" matches none), never the company's.
  return { person, catalogId: await catalogIdForCompany(company.id), regionId: company.role === "regional_manager" ? (company.regionId ?? "") : null };
}
