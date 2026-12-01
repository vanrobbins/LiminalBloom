// The catalog the style, size and colorway actions may write (0.7.4 spec §12.2). The action itself awaits the
// `products.edit` guard (the server-actions scan wants it in the action's own body); this names the catalog that person
// may actually write (lib/catalog/owner.ts): a standalone store's own, or the company's for a `company.catalog` holder.
// Store staff of a company store pass the guard and get null here, so they are "forbidden" and nothing is written.

import "server-only";

import { editableCatalogId } from "@/lib/catalog/owner";
import type { Member } from "@/lib/current-member";

export const catalogIdFor = (member: Member): Promise<string | null> => editableCatalogId(member.activeStoreId, member.company);
