"use server";

// Importing products into a standalone store (0.8.6 spec §4.4). Needs products.edit; the store and its catalog
// come from the session, never the request. A company store is refused (its catalog is the company's).

import { revalidatePath } from "next/cache";

import { requireSwitchForAction } from "@/lib/current-member";
import { catalogIdFor } from "@/lib/db/with-catalog";
import { importReply, setupReply, type ImportReply, type SetupReply } from "@/lib/import/run";

async function target() {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return null;
  const storeId = check.member.activeStoreId;
  return { kind: "store" as const, storeId, catalogId: await catalogIdFor(storeId) };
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
  if (reply.status === "saved" && reply.imported > 0) revalidatePath("/products");
  return reply;
}
