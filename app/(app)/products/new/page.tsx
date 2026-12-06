import { ProductForm } from "@/components/products/product-form";
import { SetupReturn } from "@/components/setup/setup-return";
import { PageHeader } from "@/components/shell/page-header";
import { notFound } from "next/navigation";
import { z } from "zod";

import { editableCatalogId } from "@/lib/catalog/owner";
import { catalogEditableFromStore, companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { requireSwitch } from "@/lib/current-member";
import { colorwayOfProps } from "@/lib/products/colorway-of";
import { listCategories } from "@/lib/products/queries";
import { styleFormData } from "@/lib/products/style-options";
import { colorwayPrefill } from "@/lib/products/styles-read";

export const dynamic = "force-dynamic";

// `?colorwayOf=<product>` is Add colorway (0.7.4): the form starts from that product and Save adds a colorway of its style.
export default async function NewProductPage({ searchParams }: { searchParams: Promise<{ colorwayOf?: string; setup?: string }> }) {
  const member = await requireSwitch("products.edit");
  const { activeStoreId } = member;
  // In a company store the definition is the company's: without company.catalog there is no form to open (as on the edit page).
  if ((await companyOfStoreCatalog(activeStoreId)) !== null && (await catalogEditableFromStore(activeStoreId, member.company)) === null) notFound();
  const [categories, catalogId, { colorwayOf, setup }] = await Promise.all([listCategories(activeStoreId), editableCatalogId(activeStoreId, member.company), searchParams]);
  const source = z.uuid().safeParse(colorwayOf).success && catalogId ? await colorwayPrefill(catalogId, colorwayOf as string) : null;
  const style = catalogId ? await styleFormData(catalogId, null, {}) : undefined;
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title={source ? "Add colorway" : "Add product"} back={{ href: "/products", label: "Products" }} />
      <SetupReturn flag={setup} />
      <ProductForm
        categories={categories}
        member={member}
        style={style}
        overrides={source ? Object.fromEntries(Object.entries(source.overrides).flatMap(([k, v]) => (v ? [[k, v]] : []))) : undefined}
        colorwayOf={source ? colorwayOfProps(colorwayOf as string, source) : undefined}
      />
    </div>
  );
}
