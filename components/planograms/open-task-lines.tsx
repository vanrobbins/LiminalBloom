// Under the status row (0.8.1 spec §5.3): up to three open tasks for this planogram, one line each, linking to the task
// sheet, then "+ N more" to the Everyone list narrowed to this planogram. Nothing when there are none.

import Link from "next/link";

import { taskStatus } from "@/lib/tasks/status";
import type { TaskRow } from "@/lib/tasks/types";
import { assigneeText, dueText } from "@/lib/tasks/words";

const SHOWN = 3;

export function OpenTaskLines({ tasks, fixtureId, today }: { tasks: readonly TaskRow[]; fixtureId: string; today: string }) {
  if (tasks.length === 0) return null;
  const more = tasks.length - SHOWN;
  return (
    <ul aria-label="Open tasks" className="flex flex-col">
      {tasks.slice(0, SHOWN).map((t) => (
        <li key={t.id}>
          <Link href={`/tasks?open=${t.id}`} data-open-task={t.id} className={`inline-flex min-h-11 items-center text-sm underline-offset-4 hover:underline ${taskStatus(t, today) === "overdue" ? "text-danger" : "text-ink-muted"}`}>
            Task: {[t.title, assigneeText(t), dueText(t.dueDate, today)].filter(Boolean).join(" · ")}
          </Link>
        </li>
      ))}
      {more > 0 ? (
        <li>
          <Link href={`/tasks?view=everyone&for=${fixtureId}`} className="inline-flex min-h-11 items-center text-sm text-ink-muted underline underline-offset-4">
            + {more} more
          </Link>
        </li>
      ) : null}
    </ul>
  );
}
