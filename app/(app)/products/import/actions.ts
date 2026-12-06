"use server";

// Importing products into a standalone store (0.8.6 spec §4.4). Needs products.edit; the store and its catalog
// come from the session, never the request. A company store is refused (its catalog is the company's).

import { appRules } from "@liminal-bloom/services/limits";
import { revalidatePath } from "next/cache";

import { requireSwitchForAction } from "@/lib/current-member";
import { catalogIdFor } from "@/lib/db/with-catalog";
import { limiter } from "@/lib/auth";
import { importReply, setupReply, tooManyImports, type ImportReply, type SetupReply } from "@/lib/import/run";

async function target(check: Extract<Awaited<ReturnType<typeof requireSwitchForAction>>, { status: "ok" }>) {
  const storeId = check.member.activeStoreId;
  return { kind: "store" as const, storeId, catalogId: await catalogIdFor(storeId) };
}

/** The catalog's categories and keys, for the preview. */
export async function importSetupAction(): Promise<SetupReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  return setupReply(await target(check));
}

/** Adds the rows the browser sent (mapped cell text only), after checking them again. */
export async function importProductsAction(raw: unknown): Promise<ImportReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  if (!(await limiter.limit(`import:${check.member.user.id}`, appRules.importHour)).ok) return { status: "invalid", message: tooManyImports };
  const reply = await importReply(await target(check), raw);
  if (reply.status === "saved" && reply.imported > 0) revalidatePath("/products");
  return reply;
}
