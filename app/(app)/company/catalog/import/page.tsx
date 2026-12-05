// /company/catalog/import (0.8.6 spec §6): spreadsheet import into the company's catalog. company.catalog only
// (owner and Corporate Admin); the products land unassigned. The actions check the switch again.

import { redirect } from "next/navigation";

import { ImportSteps } from "@/components/import/import-steps";
import { PageHeader } from "@/components/shell/page-header";
import { requireCatalogReader } from "@/lib/catalog/company-guard";
import { IMPORT_TEXT } from "@/lib/import/text";

import { importProductsAction, importSetupAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function CatalogImportPage() {
  const { person } = await requireCatalogReader();
  if (person.kind === "company-only" || !person.company.switches.includes("company.catalog")) redirect("/company/catalog");
  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader title={IMPORT_TEXT.title} back={{ href: "/company/catalog", label: "Catalog" }} />
      <ImportSteps kind="company" setupAction={importSetupAction} importAction={importProductsAction} />
    </div>
  );
}
