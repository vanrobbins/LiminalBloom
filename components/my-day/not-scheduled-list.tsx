// The viewer's open tasks that no block holds, today or later (0.8.3 spec §6). Each opens in Tasks.

import Link from "next/link";

import type { TaskRow } from "@/lib/tasks/types";
import { taskMeta } from "@/lib/tasks/words";
import { taskStatus } from "@/lib/tasks/status";

export function NotScheduledList({ tasks, today }: { tasks: TaskRow[]; today: string }) {
  if (tasks.length === 0) return null;
  return (
    <section aria-labelledby="not-scheduled" className="mt-8">
      <h2 id="not-scheduled" className="font-medium">
        Not on the schedule
      </h2>
      <p className="text-sm text-ink-muted">Your open tasks that no block holds yet.</p>
      <ul className="mt-2 divide-y divide-line-subtle">
        {tasks.map((t) => (
          <li key={t.id}>
            <Link href={`/tasks?open=${t.id}`} className="flex min-h-11 flex-col justify-center py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
              <span className="font-medium wrap-break-word">{t.title}</span>
              <span className="text-sm text-ink-muted wrap-break-word">{taskMeta(t, today, taskStatus(t, today) === "overdue").join(" · ")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
