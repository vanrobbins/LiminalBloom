// What a run and its racks are called (run names spec §2). A run has a name; a
// rack in it goes by "{Run} · {position}" unless it has a name of its own.

import { compareNames } from "@/lib/natural-sort";

import { MAX_NAME } from "./limits";
import type { Fixture, FrameRun } from "./types";

type Named = Pick<Fixture, "name" | "runId" | "runIndex">;

/** The name a rack shows: its own, or the run's with its place in the run (1-based). */
export function shownName(runs: readonly Pick<FrameRun, "id" | "name">[], f: Named): string {
  if (f.name !== null) return f.name;
  const run = runs.find((r) => r.id === f.runId);
  return `${run?.name ?? "Rack"} · ${(f.runIndex ?? 0) + 1}`;
}

/** The rack in a location line (Search): in a run, the run then the rack ("Back wall run · Rack 3"); else shownName. */
export function locationName(runs: readonly Pick<FrameRun, "id" | "name">[], f: Named): string {
  const run = f.runId === null ? undefined : runs.find((r) => r.id === f.runId);
  return run ? `${run.name} · ${f.name ?? (f.runIndex ?? 0) + 1}` : shownName(runs, f);
}

/** What a planogram is called: its run's name for a run (which has one planogram, on its anchor), else the fixture's. */
export function planogramName(runs: readonly Pick<FrameRun, "id" | "name">[], f: Named): string {
  const run = f.runId === null ? undefined : runs.find((r) => r.id === f.runId);
  return run?.name ?? shownName(runs, f);
}

/** The name a rack needs once it is on its own: its own, or "{Run} {position}" (trimmed to fit). */
export function looseName(runs: readonly Pick<FrameRun, "id" | "name">[], f: Named): string {
  if (f.name !== null) return f.name;
  const run = runs.find((r) => r.id === f.runId);
  const suffix = ` ${(f.runIndex ?? 0) + 1}`;
  return `${(run?.name ?? "Rack").slice(0, MAX_NAME - suffix.length)}${suffix}`;
}

/** Fixtures in the order people expect: by the name they show. */
export function byShownName<T extends Named>(runs: readonly Pick<FrameRun, "id" | "name">[], items: readonly T[]): T[] {
  return [...items].sort((a, b) => compareNames(shownName(runs, a), shownName(runs, b)));
}
