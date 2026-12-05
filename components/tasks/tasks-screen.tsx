// /tasks (0.8.1 spec §5.1): Yours | Everyone, the Everyone filters, the list and the task sheet. The tabs and filters are
// links in the URL (`?view=`, `?status=`), so a Hub row or a palette command lands on the right list; the sheet is `?open=`.
// The sheet reads its task from what the page sent, so a refresh after Start or Mark complete shows the new state.

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { Fold } from "@/components/ui/fold";
import type { StoreFilter } from "@/lib/tasks/queries";
import type { LinkChoice, Person, TaskRow } from "@/lib/tasks/types";

import { TaskList } from "./task-list";
import { TaskSheet } from "./task-sheet";

export type TasksView = "yours" | "everyone";

const FILTERS: readonly { value: StoreFilter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "overdue", label: "Overdue" },
  { value: "unassigned", label: "Unassigned" },
  { value: "complete", label: "Complete" },
];
const EMPTY: Record<StoreFilter, string> = { open: "No open tasks.", overdue: "No overdue tasks.", unassigned: "No unassigned tasks.", complete: "Nothing completed yet." };

type TasksScreenProps = {
  view: TasksView;
  status: StoreFilter;
  /** One planogram's tasks (`?for=`): its fixture id and its name for the note, null when not narrowed. */
  forId: string | null;
  forName: string | null;
  today: string;
  tasks: TaskRow[];
  /** Yours: the viewer's last completed ones. */
  completed: TaskRow[];
  /** The task `?open=` names, when it is not in the list shown. */
  openTask: TaskRow | null;
  openId: string | null;
  viewerId: string;
  canManage: boolean;
  /** For Edit in the sheet (tasks.manage only). */
  people?: readonly Person[];
  choices?: readonly LinkChoice[];
};

export function TasksScreen({ view, status, forId, forName, today, tasks, completed, openTask, openId, viewerId, canManage, people, choices }: TasksScreenProps) {
  const router = useRouter();
  const [opened, setOpened] = useState<string | null>(openId);
  const [showCompleted, setShowCompleted] = useState(false);
  const current = opened ? ([...tasks, ...completed, ...(openTask ? [openTask] : [])].find((t) => t.id === opened) ?? null) : null;

  function open(id: string | null) {
    setOpened(id);
    // The address follows the sheet without another trip to the server.
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("open", id);
    else url.searchParams.delete("open");
    window.history.replaceState(null, "", url);
  }
  const go = (params: Record<string, string | null>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) next.set(key, value);
    router.push(`/tasks${next.size ? `?${next}` : ""}`);
  };

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label="Tasks"
        options={[
          { value: "yours", label: "Yours" },
          { value: "everyone", label: "Everyone" },
        ]}
        value={view}
        onChange={(next) => go({ view: next === "everyone" ? "everyone" : null })}
      />
      {view === "everyone" ? (
        <>
          <SegmentedControl compact label="Show" options={FILTERS} value={status} onChange={(next) => go({ view: "everyone", status: next === "open" ? null : next, for: forId })} />
          {forName ? (
            <p className="text-sm text-ink-muted">
              Tasks for {forName}.{" "}
              <Link href="/tasks?view=everyone" className="underline underline-offset-4">
                All tasks
              </Link>
            </p>
          ) : null}
          <TaskList tasks={tasks} today={today} onOpen={open} empty={EMPTY[status]} label="Tasks" />
        </>
      ) : (
        <>
          <TaskList tasks={tasks} today={today} onOpen={open} empty="Nothing assigned to you." label="Your tasks" />
          {completed.length > 0 ? (
            <Fold title="Completed" summary={String(completed.length)} open={showCompleted} onToggle={() => setShowCompleted((v) => !v)}>
              <TaskList tasks={completed} today={today} onOpen={open} empty="" label="Completed" />
            </Fold>
          ) : null}
        </>
      )}
      <TaskSheet task={current} today={today} viewerId={viewerId} canManage={canManage} onClose={() => open(null)} people={people} choices={choices} />
    </div>
  );
}
