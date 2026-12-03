// What the task sheet shows about a task (0.8.1 spec §5.1): note, For (a link), Assigned to, Due, status, who made it
// and when, how it ended, and where the floor stands for a linked open task. Read-only; the actions are beside it.

"use client";

import Link from "next/link";

import { LocalTime } from "@/components/time/local-time";
import { InfoPopover } from "@/components/ui/info-popover";
import { taskStatus } from "@/lib/tasks/status";
import type { TaskRow } from "@/lib/tasks/types";
import { dueText, floorNote, linkText } from "@/lib/tasks/words";

import { TaskStatusBadge } from "./task-status-badge";

/** Where the link goes: the planogram, or its Quick Adjust page. */
const hrefOf = (task: TaskRow) => (task.fixtureId ? `/planograms/${task.fixtureId}${task.adjustmentId ? "/adjust" : ""}` : null);

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
      <dt className="shrink-0 text-sm text-ink-muted sm:w-28">{label}</dt>
      <dd className="min-w-0 text-ink wrap-break-word">{children}</dd>
    </div>
  );
}

export function TaskDetail({ task, today }: { task: TaskRow; today: string }) {
  const status = taskStatus(task, today);
  const link = linkText(task);
  const href = hrefOf(task);
  const floor = task.state === "complete" ? null : floorNote(task.floor);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <TaskStatusBadge status={status} />
      </div>
      {task.note ? <p className="whitespace-pre-wrap text-ink wrap-break-word">{task.note}</p> : null}
      <dl className="flex flex-col gap-2">
        <Row label="For">
          {link && href ? (
            <Link href={href} className="underline underline-offset-4">
              {link}
            </Link>
          ) : (
            "Nothing linked"
          )}
        </Row>
        <Row label="Assigned to">
          {task.assigneeId === null && !task.leftStore ? "Unassigned" : task.leftStore ? `Unassigned. Left the store: ${task.assigneeName ?? "someone"}` : task.assigneeName}
        </Row>
        <Row label="Due">{task.dueDate ? dueText(task.dueDate, today) : "No due date"}</Row>
        <Row label="Created">
          by {task.createdByName} · <LocalTime at={task.createdAt} />
        </Row>
        {task.startedAt && task.state !== "complete" ? (
          <Row label="Started">
            <LocalTime at={task.startedAt} />
          </Row>
        ) : null}
        {task.state === "complete" && task.completedAt ? (
          <Row label="Completed">
            <LocalTime at={task.completedAt} /> by {task.completedByName}
          </Row>
        ) : null}
      </dl>
      {floor ? (
        <p className="flex flex-wrap items-center gap-x-1 text-sm text-ink-muted">
          <span>
            {floor.text}
            {floor.at && floor.by ? (
              <>
                {" "}
                <LocalTime at={floor.at} /> · {floor.by}
              </>
            ) : null}
          </span>
          <InfoPopover term="setOnFloor" />
        </p>
      ) : null}
      {task.state === "complete" && task.setVersion !== null && task.fixtureName ? (
        <p className="text-sm text-ink-muted">
          Marked {task.fixtureName} Version {task.setVersion} as set on the floor.
        </p>
      ) : null}
    </div>
  );
}
