// The block sheet's Tasks section (0.8.2 spec §6.2): the tasks linked to the block, Unlink, and a searchable list of
// open tasks to link ("Not scheduled yet" first). Linking never changes a task's assignee; when the assignee isn't in
// the block it says so (allowed). The parent holds the linked ids; the sheet turns them into link/unlink ops on Done.

"use client";

import { useId, useState } from "react";

import { TaskStatusBadge } from "@/components/tasks/task-status-badge";
import { Button } from "@/components/ui/button";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { STATUS_LABEL } from "@/lib/tasks/words";
import type { TaskStatus } from "@/lib/tasks/types";
import { MAX_TASKS_PER_BLOCK } from "@liminal-bloom/scheduler/limits";
import type { ScheduleTask, ScheduleTaskSource } from "@liminal-bloom/scheduler/model";

type TaskLinksProps = {
  source: ScheduleTaskSource;
  linked: readonly string[];
  /** Task ids already linked to a block this week. */
  scheduled: ReadonlySet<string>;
  /** Names of the people in the block, for the mismatch line. */
  memberNames: ReadonlySet<string>;
  readOnly: boolean;
  onChange: (ids: string[]) => void;
};

const byDue = (a: ScheduleTask, b: ScheduleTask) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.title.localeCompare(b.title);
const isStatus = (value: string): value is TaskStatus => value in STATUS_LABEL;

function TaskLine({ task, members }: { task: ScheduleTask; members: ReadonlySet<string> }) {
  const stranger = task.assigneeName !== null && !members.has(task.assigneeName);
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink">{task.title}</span>
        {isStatus(task.status) ? <TaskStatusBadge status={task.status} /> : null}
      </span>
      <span className="text-sm text-ink-muted">{[task.forText, task.assigneeName, task.dueDate ? `Due ${task.dueDate}` : null].filter(Boolean).join(" · ") || "No one assigned"}</span>
      {stranger ? <span className="text-sm text-ink-muted">{task.assigneeName} isn&apos;t in this block</span> : null}
    </span>
  );
}

export function TaskLinks({ source, linked, scheduled, memberNames, readOnly, onChange }: TaskLinksProps) {
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const searchId = useId();
  const byId = new Map(source.tasks.map((t) => [t.id, t]));
  const q = query.trim().toLowerCase();
  const open = source.tasks.filter((t) => !linked.includes(t.id) && (q === "" || t.title.toLowerCase().includes(q))).sort(byDue);
  const groups = [
    { name: "Not scheduled yet", tasks: open.filter((t) => !scheduled.has(t.id)) },
    { name: "Other tasks", tasks: open.filter((t) => scheduled.has(t.id)) },
  ].filter((g) => g.tasks.length > 0);
  const full = linked.length >= MAX_TASKS_PER_BLOCK;

  return (
    <section aria-label="Tasks" className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-ink">Tasks</h3>
      {linked.length === 0 ? <p className="text-sm text-ink-muted">No tasks linked.</p> : null}
      <ul className="flex flex-col gap-2">
        {linked.map((id) => {
          const task = byId.get(id);
          return (
            <li key={id} className="flex items-start gap-2 rounded border border-line-subtle p-2">
              {task ? <TaskLine task={task} members={memberNames} /> : <span className="flex-1 text-sm text-ink-muted">A task that is no longer open</span>}
              {readOnly ? null : (
                <Button variant="secondary" aria-label={`Unlink ${task?.title ?? "task"}`} onClick={() => onChange(linked.filter((x) => x !== id))}>
                  Unlink
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {readOnly || !source.canLink ? null : picking ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={searchId} className="text-sm text-ink">
            Search tasks
          </label>
          <input id={searchId} type="search" className={FIELD_CLASSES} value={query} onChange={(e) => setQuery(e.target.value)} />
          {full ? <p className="text-sm text-ink-muted">A block holds up to {MAX_TASKS_PER_BLOCK} tasks.</p> : null}
          {groups.length === 0 ? <p className="text-sm text-ink-muted">No open tasks to link.</p> : null}
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name} className="flex flex-col gap-1">
              <h4 className="text-sm text-ink-muted">{g.name}</h4>
              {g.tasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  disabled={full}
                  className="flex min-h-11 items-center rounded px-2 py-1 hover:bg-line-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60"
                  onClick={() => {
                    onChange([...linked, t.id]);
                    setPicking(false);
                    setQuery("");
                  }}
                >
                  <TaskLine task={t} members={new Set([t.assigneeName ?? ""])} />
                </button>
              ))}
            </div>
          ))}
          <Button variant="secondary" onClick={() => setPicking(false)}>
            Close list
          </Button>
        </div>
      ) : (
        <Button variant="secondary" className="self-start" disabled={full} onClick={() => setPicking(true)}>
          Link a task
        </Button>
      )}
    </section>
  );
}
