import { redirect } from "next/navigation";

import { CompanyCatalogScope } from "@/components/catalog/company-scope";
import { ProductForm } from "@/components/products/product-form";
import { PageHeader } from "@/components/shell/page-header";
import { requireCatalogReader } from "@/lib/catalog/company-guard";
import { catalogCategories } from "@/lib/catalog/queries";

export const dynamic = "force-dynamic";

export default async function NewCatalogProductPage() {
  const { person, catalogId } = await requireCatalogReader();
  // Adding to the catalog is `company.catalog`'s; without it there is nothing to open.
  if (person.kind === "company-only" || !person.company.switches.includes("company.catalog")) redirect("/company/catalog");
  const categories = await catalogCategories(catalogId);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Add product" back={{ href: "/company/catalog", label: "Catalog" }} />
      <CompanyCatalogScope>
        <ProductForm categories={categories} member={{ switches: [] }} />
      </CompanyCatalogScope>
    </div>
  );
}
