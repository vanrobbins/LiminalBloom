import { redirect } from "next/navigation";
import { z } from "zod";

import { CompanyCatalogScope } from "@/components/catalog/company-scope";
import { ProductForm } from "@/components/products/product-form";
import { PageHeader } from "@/components/shell/page-header";
import { requireCatalogReader } from "@/lib/catalog/company-guard";
import { catalogCategories } from "@/lib/catalog/queries";
import { colorwayOfProps } from "@/lib/products/colorway-of";
import { styleFormData } from "@/lib/products/style-options";
import { colorwayPrefill } from "@/lib/products/styles-read";

export const dynamic = "force-dynamic";

// `?colorwayOf=<product>` is Add colorway (0.7.4): the form starts from that product and Save adds a colorway of its style.
export default async function NewCatalogProductPage({ searchParams }: { searchParams: Promise<{ colorwayOf?: string }> }) {
  const { person, catalogId } = await requireCatalogReader();
  // Adding to the catalog is `company.catalog`'s; without it there is nothing to open.
  if (person.kind === "company-only" || !person.company.switches.includes("company.catalog")) redirect("/company/catalog");
  const { colorwayOf } = await searchParams;
  const [categories, source, style] = await Promise.all([
    catalogCategories(catalogId),
    z.uuid().safeParse(colorwayOf).success ? colorwayPrefill(catalogId, colorwayOf as string) : null,
    styleFormData(catalogId, null, {}),
  ]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title={source ? "Add colorway" : "Add product"} back={{ href: "/company/catalog", label: "Catalog" }} />
      <CompanyCatalogScope>
        <ProductForm
          categories={categories}
          member={{ switches: [] }}
          style={style}
          overrides={source ? Object.fromEntries(Object.entries(source.overrides).flatMap(([k, v]) => (v ? [[k, v]] : []))) : undefined}
          colorwayOf={source ? colorwayOfProps(colorwayOf as string, source) : undefined}
        />
      </CompanyCatalogScope>
    </div>
  );
}
