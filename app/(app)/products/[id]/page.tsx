import { notFound } from "next/navigation";
import { z } from "zod";

import { DeleteProductButton } from "@/components/products/delete-product-button";
import { ForceDeleteProductButton } from "@/components/products/force-delete-product-button";
import { ProductForm } from "@/components/products/product-form";
import { PageHeader } from "@/components/shell/page-header";
import { ProductStock } from "@/components/stock/product-stock";
import { editableCatalogId } from "@/lib/catalog/owner";
import { catalogEditableFromStore, companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { requireSwitch } from "@/lib/current-member";
import { listCategories, productDetail } from "@/lib/products/queries";
import { styleFormData } from "@/lib/products/style-options";

export const dynamic = "force-dynamic";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const member = await requireSwitch("products.edit");
  const { activeStoreId } = member;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [detail, categories, company, editableCatalog] = await Promise.all([
    productDetail(activeStoreId, id),
    listCategories(activeStoreId),
    companyOfStoreCatalog(activeStoreId),
    catalogEditableFromStore(activeStoreId, member.company),
  ]);
  if (!detail) notFound();
  // In a company store the definition is the company's: without company.catalog it is read-only, so there is no form to open.
  if (company !== null && editableCatalog === null) notFound();
  const catalogId = await editableCatalogId(activeStoreId, member.company);
  const style = catalogId ? await styleFormData(catalogId, detail.product.id, detail) : undefined;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title={detail.product.name} back={{ href: "/products", label: "Products" }} />
      <ProductStock product={detail.product} sizes={detail.sizes} member={member} />
      {/* Keyed by version: after "changed on another device" the refreshed values replace the typed ones. */}
      <ProductForm key={detail.product.version} categories={categories} product={detail.product} overrides={detail.overrides} member={member} style={style} />
      <div className="mt-10 border-t border-line-subtle pt-6">
        <div className="flex flex-wrap items-center gap-3">
          <DeleteProductButton productId={detail.product.id} version={detail.product.version} name={detail.product.name} inCompanyStore={company !== null} />
          {/* Company catalog editors only: a plain delete is refused while the product is placed, this one removes the places too. */}
          {editableCatalog !== null ? <ForceDeleteProductButton productId={detail.product.id} version={detail.product.version} name={detail.product.name} /> : null}
        </div>
      </div>
    </div>
  );
}
