// "Your tasks" (0.8.1 spec §5.4), for everyone: the viewer's open tasks in order, five rows, and a way to the rest on /tasks.
// Hides when there is nothing (shownCards). Rows link to the task sheet; no buttons here.

import { ClipboardList } from "lucide-react";

import type { YourTasks } from "@/lib/tasks/hub";

import { CARD_TITLE } from "@/lib/home/card-text";

import { HomeCard } from "./home-card";
import { TaskLinkRow } from "./task-link-row";

export function YourTasksCard({ work }: { work: YourTasks }) {
  return (
    <HomeCard title={CARD_TITLE.yourTasks} icon={ClipboardList} seeAll={{ href: "/tasks", page: "your tasks", more: work.total - work.rows.length }}>
      <ul className="flex flex-col divide-y divide-line-subtle">
        {work.rows.map((task) => (
          <TaskLinkRow key={task.id} task={task} today={work.today} />
        ))}
      </ul>
    </HomeCard>
  );
}
