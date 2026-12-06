"use server";

// Importing products into a company's catalog (0.8.6 spec §4.4). Needs company.catalog (not a regional
// manager's company.assign); the catalog comes from the company guard. Nothing is carried by any store.

import { appRules } from "@liminal-bloom/services/limits";
import { revalidatePath } from "next/cache";

import { requireCompanyForAction } from "@/lib/companies/guard";
import { catalogIdForCompany } from "@/lib/db/with-catalog";
import { limiter } from "@/lib/auth";
import { importReply, setupReply, tooManyImports, type ImportReply, type SetupReply } from "@/lib/import/run";

async function target(check: Extract<Awaited<ReturnType<typeof requireCompanyForAction>>, { status: "ok" }>) {
  return { kind: "company" as const, catalogId: await catalogIdForCompany(check.person.company.id) };
}

/** The catalog's categories and keys, for the preview. */
export async function importSetupAction(): Promise<SetupReply> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  return setupReply(await target(check));
}

/** Adds the rows the browser sent (mapped cell text only), after checking them again. */
export async function importProductsAction(raw: unknown): Promise<ImportReply> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  if (!(await limiter.limit(`import:${check.person.user.id}`, appRules.importHour)).ok) return { status: "invalid", message: tooManyImports };
  const reply = await importReply(await target(check), raw);
  if (reply.status === "saved" && reply.imported > 0) revalidatePath("/company/catalog");
  return reply;
}
