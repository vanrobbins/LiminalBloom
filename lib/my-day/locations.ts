// A task's place in words (0.8.3 spec §4.3): "Table 1 · Women's", "Quick Adjust · Table 1 · Women's", or the fixture alone
// with no zone. Pure: the fixture word is `TaskRow.fixtureName`, the zone word comes from queries.ts.

import type { TaskRow } from "@/lib/tasks/types";

import type { TaskLocation } from "./types";

type Place = { fixtureName: string; zoneName: string | null; quickAdjust: boolean };

export function locationWords({ fixtureName, zoneName, quickAdjust }: Place): string {
  return [quickAdjust ? "Quick Adjust" : null, fixtureName, zoneName].filter((part) => part !== null && part !== "").join(" · ");
}

/** Null when the task links no planogram. */
export function taskLocation(task: Pick<TaskRow, "fixtureId" | "fixtureName" | "adjustmentId">, zoneName: string | null): TaskLocation | null {
  if (task.fixtureId === null || task.fixtureName === null) return null;
  const quickAdjust = task.adjustmentId !== null;
  return {
    words: locationWords({ fixtureName: task.fixtureName, zoneName, quickAdjust }),
    href: quickAdjust ? `/planograms/${task.fixtureId}/adjust` : `/planograms/${task.fixtureId}`,
  };
}
