// The company's ladder of roles (spec 0.7.1d, 2.3): the five built-ins at their
// DEFAULT ranks plus the company-wide roles, on one scale. Those numbers only
// decide order; a store's own ranks are separate (wide-roles-place.ts). Pure: no
// database, so the writes (D3, D4) and the screen share one rule.

import { rankBetween, RANK_STEP } from "@/lib/access/rank";
import { BUILTIN_ROLES, type BuiltinRoleKey } from "@/lib/access/roles";

/** A place on the ladder: a built-in by key, or a company-wide role by id. */
export type LadderRef = { kind: "builtin"; key: BuiltinRoleKey } | { kind: "company"; id: string };
export type LadderEntry = LadderRef & { name: string; rank: number };
export type WideRoleDef = { id: string; name: string; rank: number };
/** Company-wide roles whose rank changed, not counting the role being placed. */
export type RankChange = { id: string; rank: number };

/** The id a role has on the ladder before it exists. */
export const NEW_WIDE_ROLE_ID = "(new)";

/** Company-wide roles sit below this rank number, never above Store Manager. */
const STORE_MANAGER_RANK = BUILTIN_ROLES[0].rank;

export const sameLadderRef = (a: LadderRef, b: LadderRef) => (a.kind === "builtin" ? b.kind === "builtin" && a.key === b.key : b.kind === "company" && a.id === b.id);

/** The built-ins and the company-wide roles in rank order. */
export function companyLadder(definitions: readonly WideRoleDef[]): LadderEntry[] {
  const builtins: LadderEntry[] = BUILTIN_ROLES.map((r) => ({ kind: "builtin", key: r.key, name: r.name, rank: r.rank }));
  const wide: LadderEntry[] = definitions.map((d) => ({ kind: "company", id: d.id, name: d.name, rank: d.rank }));
  return [...builtins, ...wide].sort((a, b) => a.rank - b.rank);
}

/**
 * Fresh ranks for the company-wide roles in the run containing `aroundId`: the
 * ones between its two neighbouring built-ins, spread evenly inside that gap.
 * Built-ins never move and no other run changes. Past the last built-in the
 * step is a full RANK_STEP. Null when the run does not fit (a hundred in a gap
 * of a hundred) or `aroundId` is not a company-wide role on the ladder.
 */
export function renumberWithin(ladder: readonly LadderEntry[], aroundId: string): LadderEntry[] | null {
  const at = ladder.findIndex((e) => e.kind === "company" && e.id === aroundId);
  if (at < 0) return null;
  let first = at;
  let last = at;
  while (first > 0 && ladder[first - 1].kind === "company") first--;
  while (last < ladder.length - 1 && ladder[last + 1].kind === "company") last++;
  const lower = ladder[first - 1]?.rank ?? 0;
  const upper = ladder[last + 1]?.rank ?? null;
  const count = last - first + 1;
  const step = upper === null ? RANK_STEP : Math.floor((upper - lower) / (count + 1));
  if (step < 1) return null;
  return ladder.map((e, i) => (i < first || i > last ? e : { ...e, rank: lower + step * (i - first + 1) }));
}

type Placed = { rank: number; ranks: RankChange[] };

/** A role goes at `at` in `rest` (before `rest[at]`): its rank, and fresh ranks for the roles around it when the gap is full. Null when it does not fit. */
function placeAt(rest: readonly LadderEntry[], at: number): Placed | null {
  const rank = rankBetween(rest[at - 1].rank, rest[at]?.rank ?? null);
  if (rank !== null) return { rank, ranks: [] };
  const mark: LadderEntry = { kind: "company", id: NEW_WIDE_ROLE_ID, name: "", rank: rest[at - 1].rank };
  const out = renumberWithin([...rest.slice(0, at), mark, ...rest.slice(at)], NEW_WIDE_ROLE_ID);
  if (!out) return null;
  const before = new Map(rest.flatMap((e) => (e.kind === "company" ? [[e.id, e.rank] as const] : [])));
  const ranks = out.flatMap((e) => (e.kind === "company" && e.id !== NEW_WIDE_ROLE_ID && before.get(e.id) !== e.rank ? [{ id: e.id, rank: e.rank }] : []));
  return { rank: out[at].rank, ranks };
}

export type CompanyPlacement = ({ status: "placed" } & Placed) | { status: "gone" | "full" };

/** The company rank for a new role directly below `anchor`. */
export function companyRankBelow(ladder: readonly LadderEntry[], anchor: LadderRef): CompanyPlacement {
  const i = ladder.findIndex((e) => sameLadderRef(e, anchor));
  if (i < 0) return { status: "gone" };
  const placed = placeAt(ladder, i + 1);
  return placed ? { status: "placed", ...placed } : { status: "full" };
}

export type CompanyMove = ({ status: "moved"; neighbour: LadderRef } & Placed) | { status: "gone" | "top" | "bottom" | "full" };

/**
 * Moves company-wide role `id` one place up or down the ladder. Past another
 * company-wide role the two swap ranks. Past a built-in the role takes a rank
 * directly above or below it (the built-in cannot change). Never above Store
 * Manager: the result stays greater than 100.
 */
export function companyMove(ladder: readonly LadderEntry[], id: string, direction: "up" | "down"): CompanyMove {
  const i = ladder.findIndex((e) => e.kind === "company" && e.id === id);
  if (i < 0) return { status: "gone" };
  const role = ladder[i];
  const j = direction === "up" ? i - 1 : i + 1;
  const next = ladder[j];
  if (!next) return { status: direction === "up" ? "top" : "bottom" };
  const neighbour: LadderRef = next.kind === "builtin" ? { kind: "builtin", key: next.key } : { kind: "company", id: next.id };
  if (next.kind === "company") return { status: "moved", rank: next.rank, ranks: [{ id: next.id, rank: role.rank }], neighbour };
  if (direction === "up" && j === 0) return { status: "top" };
  const rest = ladder.filter((_, k) => k !== i);
  // Up: before `next`, which is still at j. Down: after it, and it has slid to j - 1.
  const placed = placeAt(rest, j);
  if (!placed) return { status: "full" };
  if (placed.rank <= STORE_MANAGER_RANK) return { status: "top" };
  return { status: "moved", neighbour, ...placed };
}
