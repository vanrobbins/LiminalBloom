// /products/import (0.8.6 spec §6): spreadsheet import into a standalone store's catalog. Needs products.edit;
// a company store's catalog is the company's, so it has nothing here (the action refuses it too).

import { notFound } from "next/navigation";

import { ImportSteps } from "@/components/import/import-steps";
import { SetupReturn } from "@/components/setup/setup-return";
import { PageHeader } from "@/components/shell/page-header";
import { companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { requireSwitch } from "@/lib/current-member";
import { IMPORT_TEXT } from "@/lib/import/text";

import { importProductsAction, importSetupAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ImportProductsPage({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const { activeStoreId } = await requireSwitch("products.edit");
  const { setup } = await searchParams;
  if ((await companyOfStoreCatalog(activeStoreId)) !== null) notFound();
  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader title={IMPORT_TEXT.title} back={{ href: "/products", label: "Products" }} />
      <SetupReturn flag={setup} />
      <ImportSteps kind="store" setupAction={importSetupAction} importAction={importProductsAction} />
    </div>
  );
}
