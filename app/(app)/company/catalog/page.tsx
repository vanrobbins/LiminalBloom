// /company/catalog (0.7.3 spec §4.2): the company's whole catalog with how many stores carry each product. Any company
// person reads (requireCatalogReader); `company.catalog` edits and `company.assign` assigns, and every action checks
// its switch again. The catalog comes from the company guard, never the request. A regional manager's counts, and the
// regions they may assign to, are their own region's. A company person with no store has no shell, so goes to /company.

import { redirect } from "next/navigation";

import { CatalogScreen } from "@/components/catalog/catalog-screen";
import type { AssignOptions } from "@/components/catalog/group-select";
import { requireCatalogReader } from "@/lib/catalog/company-guard";
import { catalogFacets, searchCatalog } from "@/lib/catalog/queries";
import { companyView } from "@/lib/companies/queries";
import { fromSearchParams, toSearchParams } from "@/lib/products/search-params";

export const dynamic = "force-dynamic";

export default async function CompanyCatalogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { person, catalogId, regionId } = await requireCatalogReader();
  if (person.kind === "company-only") redirect("/company");
  const { company } = person;
  const initial = fromSearchParams(await searchParams);
  const [page, facets, view] = await Promise.all([searchCatalog(catalogId, initial, regionId), catalogFacets(catalogId), companyView(company)]);
  const isRegional = company.role === "regional_manager";
  // A regional manager assigns to their own region only (companyView already limits the regions to it).
  const assign: AssignOptions | null = company.switches.includes("company.assign")
    ? { canAssignAll: !isRegional, regions: view.regions.map(({ id, name }) => ({ id, name })) }
    : null;
  return (
    // Keyed on the URL so a link with a new search remounts; typing only uses replaceState, which does not re-render here.
    <CatalogScreen
      key={toSearchParams(initial).toString()}
      initial={initial}
      initialResults={page.results}
      initialTotal={page.total}
      storeCount={page.storeCount}
      regionName={isRegional ? company.regionName : null}
      categories={facets.categories.map(({ id, name }) => ({ id, name }))}
      colors={facets.colors}
      brands={facets.brands}
      canEdit={company.switches.includes("company.catalog")}
      assign={assign}
      isCatalogEmpty={facets.categories.every((c) => c.productCount === 0)}
    />
  );
}
