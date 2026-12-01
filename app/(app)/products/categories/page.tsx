import { notFound } from "next/navigation";

import { CategoryList } from "@/components/products/category-list";
import { PageHeader } from "@/components/shell/page-header";
import { catalogEditableFromStore, companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { requireSwitch } from "@/lib/current-member";
import { listCategories } from "@/lib/products/queries";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const { activeStoreId, company } = await requireSwitch("products.edit");
  const editable = (await catalogEditableFromStore(activeStoreId, company)) !== null;
  // In a company store the categories are the company's: without company.catalog they are read-only, so there is nothing to manage.
  if (!editable && (await companyOfStoreCatalog(activeStoreId)) !== null) notFound();
  // A company category delete takes every product of the category, whichever stores carry them, so its dialog counts them all.
  const categories = await listCategories(activeStoreId, editable);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Categories" back={{ href: "/products", label: "Products" }} />
      <p className="mb-6 text-ink-muted">Each category sets how much room its products take on a fixture; a product only needs its own when it differs.</p>
      <CategoryList categories={categories} />
    </div>
  );
}
