// The schedule screen for a personal schedule: the package's week board, day grid and sheets, handed this app's actions
// (bound to the plan). No task links and no "not scheduled yet" panel: personal schedules have no tasks or store members.

"use client";

import { useMemo, type ComponentProps } from "react";

import { createDay, deleteDay, saveCategories, saveDay } from "@/app/s/[id]/actions";
import { ScheduleHostProvider, ScheduleWithSheets, type ScheduleActions } from "@liminal-bloom/scheduler/react";

type Props = Omit<ComponentProps<typeof ScheduleWithSheets>, "members" | "taskSource" | "coverage" | "notScheduled" | "userId"> & { planId: string; userId: string };

export function PlanScreen({ planId, ...props }: Props) {
  const actions = useMemo<ScheduleActions>(
    () => ({
      saveDay: (input) => saveDay(planId, input),
      createDay: (input) => createDay(planId, input),
      deleteDay: (input) => deleteDay(planId, input),
      saveCategories: (input) => saveCategories(planId, input),
    }),
    [planId],
  );
  return (
    <ScheduleHostProvider actions={actions}>
      <ScheduleWithSheets {...props} members={[]} taskSource={{ tasks: [], canLink: false }} coverage={null} />
    </ScheduleHostProvider>
  );
}
