// A list of task rows, or one calm line when there are none (0.8.1 spec §5.1).

"use client";

import type { TaskRow as Task } from "@/lib/tasks/types";

import { TaskRow } from "./task-row";

type TaskListProps = { tasks: readonly Task[]; today: string; onOpen: (id: string) => void; empty: string; label: string };

export function TaskList({ tasks, today, onOpen, empty, label }: TaskListProps) {
  if (tasks.length === 0) return <p className="py-3 text-ink-muted">{empty}</p>;
  return (
    <ul aria-label={label} className="flex flex-col divide-y divide-line-subtle">
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} today={today} onOpen={onOpen} />
      ))}
    </ul>
  );
}
