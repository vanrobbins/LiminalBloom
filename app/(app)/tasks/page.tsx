// Tasks (0.8.1 spec §5.1): Yours | Everyone, filters, and the task sheet (`?open=`). Everyone in the store sees every task;
// only tasks.manage sees New task. Overdue is judged against the store's today.

import { Plus } from "lucide-react";
import Link from "next/link";
import { z } from "zod";

import { PageHeader } from "@/components/shell/page-header";
import { TasksScreen } from "@/components/tasks/tasks-screen";
import { Button } from "@/components/ui/button";
import { InfoPopover } from "@/components/ui/info-popover";
import { can } from "@/lib/access/can";
import { requireSwitch } from "@/lib/current-member";
import { linkChoices } from "@/lib/tasks/link-choices";
import { storeMembers } from "@/lib/tasks/members";
import { STORE_FILTERS, storeTasks, taskById, yourTasks } from "@/lib/tasks/queries";
import { storeTimezone } from "@/lib/store-settings";
import { storeToday } from "@/lib/time/format";

export const dynamic = "force-dynamic";

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const query = z.object({
  view: z.enum(["yours", "everyone"]).catch("yours"),
  status: z.enum(STORE_FILTERS as [string, ...string[]]).catch("open"),
  open: z.uuid().optional().catch(undefined),
  for: z.uuid().optional().catch(undefined),
});

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function TasksPage({ searchParams }: Params) {
  const member = await requireSwitch("view");
  const { activeStoreId, user } = member;
  const raw = await searchParams;
  const q = query.parse({ view: first(raw.view), status: first(raw.status), open: first(raw.open), for: first(raw.for) });
  const today = storeToday(await storeTimezone(activeStoreId));
  const canManage = can(member, "tasks.manage");

  const everyone = q.view === "everyone";
  const [list, openTask, people, choices] = await Promise.all([
    everyone ? storeTasks(activeStoreId, q.status as (typeof STORE_FILTERS)[number], today, q.for ?? null).then((tasks) => ({ open: tasks, completed: [] })) : yourTasks(activeStoreId, user.id, today),
    q.open ? taskById(activeStoreId, q.open) : null,
    // Only the Edit form needs them, and only for those who may edit.
    canManage ? storeMembers(activeStoreId) : [],
    canManage ? linkChoices(activeStoreId) : [],
  ]);
  const forName = everyone && q.for ? (list.open[0]?.fixtureName ?? "this planogram") : null;

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Tasks"
        actions={
          <>
            <InfoPopover term="task" />
            {canManage ? (
              <Button asChild icon>
                <Link href="/tasks/new" aria-label="New task">
                  <Plus aria-hidden="true" strokeWidth={1.75} className="size-5" />
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <TasksScreen
        view={q.view}
        status={q.status as (typeof STORE_FILTERS)[number]}
        forId={everyone ? (q.for ?? null) : null}
        forName={forName}
        today={today}
        tasks={list.open}
        completed={list.completed}
        openTask={openTask}
        openId={q.open ?? null}
        viewerId={user.id}
        canManage={canManage}
        people={people}
        choices={choices}
      />
    </div>
  );
}
