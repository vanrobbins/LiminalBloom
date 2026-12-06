// Where a standalone store's custom roles sit on the company-wide ladder after an upgrade (0.8.10 spec §5.2 step 4). The ladder is on the
// built-in scale (100 to 500; a company-wide role's rank is above 100), so each custom role takes its place among the five built-ins by where
// it stands in the store, and the customs in one gap are spread evenly across it. Order is kept, so a store added later nests like this one.
// Pure.

import { BUILTIN_ROLES } from "@/lib/access/roles";
import { RANK_STEP } from "@/lib/access/rank";

export type UpgradeRole = { id: string; rank: number; builtin: string | null; companyRoleId: string | null };

const DEFAULT_RANK = new Map<string, number>(BUILTIN_ROLES.map((r) => [r.key, r.rank]));

/**
 * The company rank of each custom role (own to the store: no built-in key, no company copy), or null when one has no built-in above it
 * (nothing may sit above the Store Manager) or the store has no Store Manager row.
 */
export function upgradeRanks(roles: readonly UpgradeRole[]): { id: string; rank: number }[] | null {
  const ordered = [...roles].sort((a, b) => a.rank - b.rank);
  const out: { id: string; rank: number }[] = [];
  let anchor: number | null = null;
  let gap: UpgradeRole[] = [];
  const flush = () => {
    gap.forEach((role, i) => out.push({ id: role.id, rank: (anchor ?? 0) + Math.floor((RANK_STEP * (i + 1)) / (gap.length + 1)) }));
    gap = [];
  };
  for (const role of ordered) {
    if (role.builtin !== null) {
      flush();
      anchor = DEFAULT_RANK.get(role.builtin) ?? null;
    } else if (role.companyRoleId === null) {
      if (anchor === null) return null;
      gap.push(role);
    }
  }
  flush();
  return out;
}
