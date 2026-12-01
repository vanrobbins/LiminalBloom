import { redirect } from "next/navigation";

import { CompanyCatalogScope } from "@/components/catalog/company-scope";
import { CategoryList } from "@/components/products/category-list";
import { PageHeader } from "@/components/shell/page-header";
import { requireCatalogReader } from "@/lib/catalog/company-guard";
import { catalogCategories } from "@/lib/catalog/queries";

export const dynamic = "force-dynamic";

export default async function CatalogCategoriesPage() {
  const { person, catalogId } = await requireCatalogReader();
  if (person.kind === "company-only" || !person.company.switches.includes("company.catalog")) redirect("/company/catalog");
  // Every product of a category goes with it, whichever stores carry them, so the counts are the catalog's.
  const categories = await catalogCategories(catalogId);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Categories" back={{ href: "/company/catalog", label: "Catalog" }} />
      <p className="mb-6 text-ink-muted">Each category sets how much room its products take on a fixture; a product only needs its own when it differs.</p>
      <CompanyCatalogScope>
        <CategoryList categories={categories} />
      </CompanyCatalogScope>
    </div>
  );
}
