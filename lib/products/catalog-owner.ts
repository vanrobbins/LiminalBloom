// The guard for the style, size and colorway actions (0.7.4 spec §12.2): `products.edit` in the active store,
// and then the catalog that person may actually write (lib/catalog/owner.ts). Store staff of a company store
// pass the first and fail the second, so they are "forbidden" and nothing is written.

import "server-only";

import { editableCatalogId } from "@/lib/catalog/owner";
import { requireSwitchForAction, type Member } from "@/lib/current-member";

export type CatalogOwner = { status: "ok"; catalogId: string; member: Member } | { status: "forbidden" };

export async function catalogOwner(): Promise<CatalogOwner> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { member } = check;
  const catalogId = await editableCatalogId(member.activeStoreId, member.company);
  return catalogId === null ? { status: "forbidden" } : { status: "ok", catalogId, member };
}
