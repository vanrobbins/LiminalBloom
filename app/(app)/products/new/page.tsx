import { ProductForm } from "@/components/products/product-form";
import { PageHeader } from "@/components/shell/page-header";
import { notFound } from "next/navigation";

import { catalogEditableFromStore, companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { requireSwitch } from "@/lib/current-member";
import { listCategories } from "@/lib/products/queries";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  const member = await requireSwitch("products.edit");
  const { activeStoreId } = member;
  // In a company store the definition is the company's: without company.catalog there is no form to open (as on the edit page).
  if ((await companyOfStoreCatalog(activeStoreId)) !== null && (await catalogEditableFromStore(activeStoreId, member.company)) === null) notFound();
  const categories = await listCategories(activeStoreId);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Add product" back={{ href: "/products", label: "Products" }} />
      <ProductForm categories={categories} member={member} />
    </div>
  );
}
