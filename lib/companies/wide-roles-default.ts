// The nesting check for a store that does not exist yet (spec 0.7.1d): every store added later starts as the five
// built-ins at their default ranks plus a copy of each company-wide role at its company rank. A write that changes
// the definitions' permissions or order checks this virtual store as well as the real ones, so a company with no
// store (or a ladder only a future store would show) cannot be set up to break nesting. Pure.

import { nestingProblem, type NestingProblem } from "@/lib/access/nesting";
import { BUILTIN_ROLES } from "@/lib/access/roles";
import { sameName } from "@/lib/access/roles-write";
import type { Switch } from "@/lib/access/switches";

export type DefaultStoreDef = { id: string; name: string; rank: number; switches: readonly Switch[] };

/** The first place a new store would not nest, given the definitions as they will be after the change; null when it nests. */
export function defaultStoreProblem(definitions: readonly DefaultStoreDef[]): NestingProblem | null {
  return nestingProblem([
    ...BUILTIN_ROLES.map((r) => ({ id: r.key, name: r.name, rank: r.rank, switches: r.switches })),
    ...definitions.map((d) => ({ id: d.id, name: d.name, rank: d.rank, switches: d.switches })),
  ]);
}

/** A new store holds the five built-ins by name, so a definition may not take one: its copy would clash in every store added later. */
export const isBuiltinName = (name: string): boolean => BUILTIN_ROLES.some((r) => sameName(r.name, name));
