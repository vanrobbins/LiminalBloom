"use server";

// Importing products into a company's catalog (0.8.6 spec §4.4). Needs company.catalog (not a regional
// manager's company.assign); the catalog comes from the company guard. Nothing is carried by any store.

import { revalidatePath } from "next/cache";

import { requireCompanyForAction } from "@/lib/companies/guard";
import { catalogIdForCompany } from "@/lib/db/with-catalog";
import { importReply, setupReply, type ImportReply, type SetupReply } from "@/lib/import/run";

async function target() {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return null;
  return { kind: "company" as const, catalogId: await catalogIdForCompany(check.person.company.id) };
}

/** The catalog's categories and keys, for the preview. */
export async function importSetupAction(): Promise<SetupReply> {
  const t = await target();
  return t ? setupReply(t) : { status: "forbidden" };
}

/** Adds the rows the browser sent (mapped cell text only), after checking them again. */
export async function importProductsAction(raw: unknown): Promise<ImportReply> {
  const t = await target();
  if (!t) return { status: "forbidden" };
  const reply = await importReply(t, raw);
  if (reply.status === "saved" && reply.imported > 0) revalidatePath("/company/catalog");
  return reply;
}
