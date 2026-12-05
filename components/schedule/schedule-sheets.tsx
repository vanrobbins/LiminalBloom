// The schedule's sheets live in @liminal-bloom/scheduler/react (shared with the schedule app). This is Liminal Bloom's
// wrapper: it hands them this app's server actions, the task links and the "not scheduled yet" panel, which only this
// app has. The page keeps importing `ScheduleWithSheets` from here.

"use client";

import type { ComponentProps } from "react";

import { createDay, deleteDay, saveCategories, saveDay } from "@/app/(app)/schedule/actions";
import { ScheduleHostProvider, ScheduleWithSheets as Sheets, type ScheduleActions } from "@liminal-bloom/scheduler/react";

import { NotScheduledPanel } from "./not-scheduled-panel";
import type { Coverage } from "@/lib/schedule/coverage";
import { TaskLinks } from "./task-links";

const actions: ScheduleActions = { saveDay, createDay, deleteDay, saveCategories };

type Props = Omit<ComponentProps<typeof Sheets>, "coverage" | "notScheduled"> & { coverage: Coverage | null; canManageTasks: boolean };

export function ScheduleWithSheets({ canManageTasks, ...props }: Props) {
  const { coverage, today, userId } = props;
  const notScheduled = coverage ? <NotScheduledPanel coverage={coverage} today={today} canManageTasks={canManageTasks} userId={userId} /> : null;
  return (
    <ScheduleHostProvider actions={actions} renderTaskLinks={(p) => <TaskLinks {...p} />}>
      <Sheets {...props} notScheduled={notScheduled} />
    </ScheduleHostProvider>
  );
}
