import { CategoryList } from "@/components/products/category-list";
import { PageHeader } from "@/components/shell/page-header";
import { catalogEditableFromStore } from "@/lib/catalog/store-kind";
import { requireSwitch } from "@/lib/current-member";
import { listCategories } from "@/lib/products/queries";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const { activeStoreId, company } = await requireSwitch("products.edit");
  // A company category delete takes every product of the category, whichever stores carry them, so its dialog counts them all.
  const categories = await listCategories(activeStoreId, (await catalogEditableFromStore(activeStoreId, company)) !== null);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Categories" back={{ href: "/products", label: "Products" }} />
      <p className="mb-6 text-ink-muted">Each category sets how much room its products take on a fixture; a product only needs its own when it differs.</p>
      <CategoryList categories={categories} />
    </div>
  );
}
