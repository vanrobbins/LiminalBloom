import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { CompanyCatalogScope } from "@/components/catalog/company-scope";
import { DeleteProductButton } from "@/components/products/delete-product-button";
import { ForceDeleteProductButton } from "@/components/products/force-delete-product-button";
import { ProductForm } from "@/components/products/product-form";
import { PageHeader } from "@/components/shell/page-header";
import { requireCatalogReader } from "@/lib/catalog/company-guard";
import { catalogCategories, catalogProductDetail } from "@/lib/catalog/queries";
import { styleFormData } from "@/lib/products/style-options";

export const dynamic = "force-dynamic";

export default async function EditCatalogProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { person, catalogId } = await requireCatalogReader();
  if (person.kind === "company-only" || !person.company.switches.includes("company.catalog")) redirect("/company/catalog");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [detail, categories] = await Promise.all([catalogProductDetail(catalogId, id), catalogCategories(catalogId)]);
  if (!detail) notFound();
  const style = await styleFormData(catalogId, detail.product.id, detail);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title={detail.product.name} back={{ href: "/company/catalog", label: "Catalog" }} />
      <CompanyCatalogScope>
        {/* Keyed by version: after "changed on another device" the refreshed values replace the typed ones. */}
        <ProductForm key={detail.product.version} categories={categories} product={detail.product} overrides={detail.overrides} member={{ switches: [] }} style={style} />
        <div className="mt-10 border-t border-line-subtle pt-6">
          <div className="flex flex-wrap items-center gap-3">
            <DeleteProductButton productId={detail.product.id} version={detail.product.version} name={detail.product.name} />
            <ForceDeleteProductButton productId={detail.product.id} version={detail.product.version} name={detail.product.name} />
          </div>
        </div>
      </CompanyCatalogScope>
    </div>
  );
}
