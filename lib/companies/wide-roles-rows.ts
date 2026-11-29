// The company-wide roles screen's rows (spec 0.7.1d, 5.1): the ladder in order. A built-in is an inert row (it marks
// where company-wide roles sit; each store keeps its own name and switches), a company-wide role is editable when the
// viewer holds company.roles. Ladder ids: `builtin:<key>` for a built-in, the definition's id for a company-wide role.
// Pure, so the page, the actions and the tests share it.

import { BUILTIN_ROLES, withLockedSwitches, type BuiltinRoleKey } from "@/lib/access/roles";
import type { RoleRow, RolesView } from "@/lib/access/roles-view";
import type { Switch } from "@/lib/access/switches";

import { companyLadder, type LadderRef } from "./wide-roles-ladder";

export type WideRoleInput = { id: string; name: string; rank: number; version: number; switches: Switch[]; requiresTwoFactor: boolean };

const PREFIX = "builtin:";
const NOBODY = { names: [] as string[], invitations: 0 };

export const refId = (ref: LadderRef): string => (ref.kind === "builtin" ? `${PREFIX}${ref.key}` : ref.id);

/** The ladder place an id names, or null for one that is no role (an unknown built-in, an empty id). */
export function parseRefId(id: string): LadderRef | null {
  if (id.startsWith(PREFIX)) {
    const key = id.slice(PREFIX.length);
    return BUILTIN_ROLES.some((r) => r.key === key) ? { kind: "builtin", key: key as BuiltinRoleKey } : null;
  }
  return id === "" ? null : { kind: "company", id };
}

export function wideView(definitions: readonly WideRoleInput[], canEdit: boolean, holds: readonly Switch[], stores: readonly string[]): Pick<RolesView, "roles" | "holds" | "canMovePeople" | "placements" | "wide"> {
  const ladder = companyLadder(definitions);
  const byId = new Map(definitions.map((d) => [d.id, d]));
  const roles: RoleRow[] = ladder.map((entry, i) => {
    const base = { id: refId(entry), name: entry.name, rank: entry.rank, relation: null, locked: [], people: NOBODY, company: null };
    if (entry.kind === "builtin") {
      // The default switches stand in for each store's own, so the nesting notes between company-wide roles are close; the server checks every store.
      const switches = withLockedSwitches(BUILTIN_ROLES.find((r) => r.key === entry.key)?.switches ?? [], entry.key);
      return { ...base, builtin: entry.key, version: 1, switches: [...switches], requiresTwoFactor: false, editable: false, upId: null, downId: null, inert: true };
    }
    const d = byId.get(entry.id);
    const above = ladder[i - 1];
    const below = ladder[i + 1];
    // Never above Store Manager: nothing to swap with when it sits directly below it.
    const up = above && !(above.kind === "builtin" && above.key === "store_manager") ? refId(above) : null;
    return { ...base, builtin: null, version: d?.version ?? 1, switches: [...(d?.switches ?? [])], requiresTwoFactor: d?.requiresTwoFactor ?? false, editable: canEdit, upId: canEdit ? up : null, downId: canEdit && below ? refId(below) : null };
  });
  return {
    roles,
    holds: [...holds],
    canMovePeople: canEdit,
    placements: roles.map((r) => ({ id: r.id, name: r.name })),
    wide: {
      canEdit,
      stores: canEdit ? [...stores] : [],
      destinations: roles.map((r) => ({ id: r.id, name: r.inert ? `${r.name} (each store's own)` : r.name })),
      defaultBelowId: refId({ kind: "builtin", key: "sales_associate" }),
    },
  };
}
