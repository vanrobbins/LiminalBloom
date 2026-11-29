// Where a company-wide role's copy sits in ONE store (spec 0.7.1d, 2.3 and 4.4):
// directly below its anchor on the ladder, found in this store by `builtin` or
// by `company_role_id`. The same rule as `place()` in roles-structure.ts, which
// is server-only: when the gap is full the store is renumbered, every `RANK_STEP`.
// A store's own roles are never moved, only renumbered with the rest. Pure.

import { rankBetween, renumberRanks } from "@/lib/access/rank";

import type { LadderRef } from "./wide-roles-ladder";

/** The fields of a store role this needs; a `Snapshot` role has them (its `companyRoleId` arrives with D5). */
export type StoreCopyRow = { id: string; rank: number; builtin: string | null; companyRoleId?: string | null };

/** The copy's rank in the store, and every other role's rank after it (renumbered, or as they were). */
export type StorePlacement =
  | { status: "placed"; rank: number; ranks: { id: string; rank: number }[] }
  | { status: "anchor-missing" | "copy-missing" | "top" };

const NEW_ROW_ID = "(new)";

const isAnchor = (r: StoreCopyRow, ref: LadderRef) => (ref.kind === "builtin" ? r.builtin === ref.key : r.companyRoleId === ref.id);
const byRank = (roles: readonly StoreCopyRow[]) => [...roles].sort((a, b) => a.rank - b.rank);

/** A role goes before `roles[at]` (at least 1: Store Manager stays first). */
function placeAt(roles: readonly StoreCopyRow[], at: number): StorePlacement {
  const above = roles[at - 1];
  const rank = rankBetween(above.rank, roles[at]?.rank ?? null);
  if (rank !== null) return { status: "placed", rank, ranks: roles.map((r) => ({ id: r.id, rank: r.rank })) };
  const ordered = [...roles.slice(0, at), { id: NEW_ROW_ID, rank: above.rank }, ...roles.slice(at)].map((r) => ({ id: r.id, rank: r.rank }));
  const renumbered = renumberRanks(ordered);
  return { status: "placed", rank: renumbered[at].rank, ranks: renumbered.filter((r) => r.id !== NEW_ROW_ID) };
}

/** A new copy directly below `anchor` in this store. */
export function placeCopyBelow(store: { roles: readonly StoreCopyRow[] }, anchor: LadderRef): StorePlacement {
  const roles = byRank(store.roles);
  const i = roles.findIndex((r) => isAnchor(r, anchor));
  return i < 0 ? { status: "anchor-missing" } : placeAt(roles, i + 1);
}

/**
 * Re-places the copy of company-wide role `copyOf` directly above `neighbour`
 * (moving up) or directly below it (moving down), the neighbour being the
 * ladder role it passed. The copy's own row is left out when looking for room;
 * store-own roles between keep their ranks.
 */
export function replaceCopy(store: { roles: readonly StoreCopyRow[] }, copyOf: string, neighbour: LadderRef, direction: "up" | "down"): StorePlacement {
  const all = byRank(store.roles);
  if (!all.some((r) => r.companyRoleId === copyOf)) return { status: "copy-missing" };
  const rest = all.filter((r) => r.companyRoleId !== copyOf);
  const i = rest.findIndex((r) => isAnchor(r, neighbour));
  if (i < 0) return { status: "anchor-missing" };
  if (direction === "up" && i === 0) return { status: "top" };
  return placeAt(rest, direction === "up" ? i : i + 1);
}
