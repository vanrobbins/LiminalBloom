// "Team tasks" (0.8.1 spec §5.4), for tasks.manage: a counts line ("2 overdue · 3 unassigned"), then the open tasks that
// are not the viewer's: overdue first, then unassigned, then due soonest. Rows link to the task sheet.

import { Users } from "lucide-react";

import type { TeamTasks } from "@/lib/tasks/hub";

import { CARD_TITLE } from "@/lib/home/card-text";

import { HomeCard } from "./home-card";
import { TaskLinkRow } from "./task-link-row";

export function TeamTasksCard({ work }: { work: TeamTasks }) {
  const counts = [work.overdue > 0 ? `${work.overdue} overdue` : null, work.unassigned > 0 ? `${work.unassigned} unassigned` : null].filter(Boolean).join(" · ");
  return (
    <HomeCard title={CARD_TITLE.teamTasks} icon={Users} seeAll={{ href: "/tasks?view=everyone", page: "tasks", more: work.total - work.rows.length }}>
      {counts ? <p className="text-sm text-ink-muted">{counts}</p> : null}
      <ul className="flex flex-col divide-y divide-line-subtle">
        {work.rows.map((task) => (
          <TaskLinkRow key={task.id} task={task} today={work.today} />
        ))}
      </ul>
    </HomeCard>
  );
}
