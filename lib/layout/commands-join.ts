// Joining a rack's chain to a run's open end (the Link button): split from
// commands-runs.ts to keep both files readable.

import { asRack, openEnds, runRacks } from "./commands-runs";
import type { NewId } from "./factories";
import { looseName } from "./run-names";
import { MAX_RUN_RACKS, isRunType, linkPoint, rackEnds } from "./runs";
import type { Fixture, Layout } from "./types";

/**
 * Joins a rack's chain onto `targetId`'s open end (the Link button, spec §4.3).
 * The rack's chain moves to meet it; the target's stays put. The left chain's
 * anchor leads the merged run, and normalize() drops the run left empty.
 */
export function joinRun(layout: Layout, rackId: string, targetId: string, side: "left" | "right", newId: NewId): Layout {
  const rack = layout.fixtures.find((f) => f.id === rackId);
  const target = layout.fixtures.find((f) => f.id === targetId);
  if (!rack || !target || !isRunType(rack.type) || rack.type !== target.type || !openEnds(layout, targetId)[side]) return layout;
  if (rack.runId !== null && rack.runId === target.runId) return layout;
  const chainOf = (f: Fixture) => (f.runId ? runRacks(layout, f.runId) : [f]);
  const moving = chainOf(rack);
  const staying = chainOf(target);
  const [first, second] = side === "right" ? [staying, moving] : [moving, staying];
  if (first.length + second.length > MAX_RUN_RACKS) return layout;

  const from = rackEnds(asRack(rack))[side === "right" ? "left" : "right"];
  const to = linkPoint(asRack(rack), asRack(target), side);
  if (!to) return layout;
  const dx = Math.round(to.x - from.x);
  const dy = Math.round(to.y - from.y);
  const movingIds = new Set(moving.map((f) => f.id));
  const index = new Map([...first, ...second].map((f, i) => [f.id, i]));
  // Joining takes the height of the chain that stays: the run is one height.
  const height = staying[0].height;
  const runId = first[0].runId ?? second[0].runId ?? newId();
  const known = layout.frameRuns.some((r) => r.id === runId);
  return {
    ...layout,
    // The run that keeps its id keeps its name; a new one is named after its first rack.
    frameRuns: known ? layout.frameRuns : [...layout.frameRuns, { id: runId, name: looseName(layout.frameRuns, first[0]), startIndex: 0, version: 0 }],
    fixtures: layout.fixtures.map((f) => {
      if (!index.has(f.id)) return f;
      const placed = movingIds.has(f.id) ? { ...f, x: f.x + dx, y: f.y + dy } : f;
      // A rack that was on its own now goes by the run.
      return { ...placed, height, name: f.runId === null ? null : f.name, runId, runIndex: index.get(f.id)! };
    }),
  };
}
