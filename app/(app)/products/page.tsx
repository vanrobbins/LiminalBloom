// Products (§3.2, Week 6.5 spec §2): find a product and manage the catalog
// from one screen. The first results render on the server from the URL, so a
// shared or refreshed link shows them straight away. /search redirects here.

import { SearchScreen } from "@/components/search/search-screen";
import { SetupReturn } from "@/components/setup/setup-return";
import { catalogEditableFromStore, companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { requireMember } from "@/lib/current-member";
import { loadLayout } from "@/lib/layout/load";
import { listBrands, listCategories, listColors, search } from "@/lib/products/queries";
import { fromSearchParams, toSearchParams } from "@/lib/products/search-params";
import { nonceParam, uuidParam } from "@/lib/url-params";

// Status changes on other devices must show on every visit (§3.2 item 8).
export const dynamic = "force-dynamic";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const member = await requireMember();
  const { activeStoreId } = member;
  const params = await searchParams;
  const initial = fromSearchParams(params);
  // A company store reads its company's catalog (0.7.3): it can list the whole of it, and defers to the company on details.
  const [company, editableCatalog] = await Promise.all([companyOfStoreCatalog(activeStoreId), catalogEditableFromStore(activeStoreId, member.company)]);
  const [page, categories, colors, brands, wholeFacets, layout] = await Promise.all([
    search(activeStoreId, initial),
    listCategories(activeStoreId),
    listColors(activeStoreId),
    listBrands(activeStoreId),
    company === null ? null : Promise.all([listColors(activeStoreId, true), listBrands(activeStoreId, true)]),
    loadLayout(activeStoreId),
  ]);
  // ?open= (the command palette's Product result, the Hub's product rows) opens a card only if it, or one of its colorways, is in these first results.
  const requested = uuidParam(params, "open");
  const openId = requested && page.results.some((r) => r.id === requested || r.colorways?.some((c) => c.id === requested)) ? requested : undefined;
  // Next keeps client state when only the search params change, so a link to
  // /products?q=… would keep the old query. Keying on the URL remounts on real
  // navigations; typing only uses replaceState, which does not re-render here.
  // A store switch keeps the URL, so the store is in the key too: otherwise the
  // refreshed page keeps showing the last store's results under the new name.
  // `n` (from the palette) is new each time it picks a product, so picking the same one twice reopens it.
  return (
    <>
      <SetupReturn flag={params.setup} />
      <SearchScreen
        key={`${activeStoreId}?${toSearchParams(initial)}&open=${openId ?? ""}&n=${nonceParam(params)}`}
        initial={initial}
        initialResults={page.results}
        initialTotal={page.total}
        initialOpenId={openId}
        categories={categories.map(({ id, name }) => ({ id, name }))}
        colors={colors}
        brands={brands}
        catalog={company === null || wholeFacets === null ? null : { company, canEditCatalog: editableCatalog !== null, colors: wholeFacets[0], brands: wholeFacets[1] }}
        layout={layout}
        member={member}
        // Every product belongs to a category, so their counts add up to the catalog.
        isCatalogEmpty={categories.every((c) => c.productCount === 0)}
      />
    </>
  );
}
