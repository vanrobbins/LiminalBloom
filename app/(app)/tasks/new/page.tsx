// New task (0.8.1 spec §5.2). `?fixture=<id>` prefills the link, the title and the due date from that planogram;
// `&adjustment=<id>` links its Quick Adjust instead. Everything is editable; the due date is copied once, never kept in step.

import { z } from "zod";

import { PageHeader } from "@/components/shell/page-header";
import { NewTaskForm } from "@/components/tasks/new-task-form";
import { requireSwitch } from "@/lib/current-member";
import { linkChoices } from "@/lib/tasks/link-choices";
import { storeMembers } from "@/lib/tasks/members";
import { prefillTitle } from "@/lib/tasks/words";

export const dynamic = "force-dynamic";

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const id = z.uuid().optional().catch(undefined);
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function NewTaskPage({ searchParams }: Params) {
  const member = await requireSwitch("tasks.manage");
  const { activeStoreId, user } = member;
  const raw = await searchParams;
  const fixtureId = id.parse(first(raw.fixture));
  const adjustmentId = id.parse(first(raw.adjustment));
  const [people, choices] = await Promise.all([storeMembers(activeStoreId), linkChoices(activeStoreId)]);

  const choice = fixtureId ? choices.find((c) => c.fixtureId === fixtureId) : undefined;
  // Only the Quick Adjust the planogram has now can be linked from here; any other id is ignored.
  const quickAdjust = !!choice && !!adjustmentId && choice.adjustmentId === adjustmentId;
  const initial = {
    title: choice ? prefillTitle(choice.name, choice.publishedVersion, quickAdjust) : "",
    note: "",
    link: choice ? { planogramId: choice.planogramId, adjustmentId: quickAdjust ? adjustmentId! : null } : null,
    assigneeId: null,
    dueDate: choice?.dueDate ?? "",
  };
  const back = choice ? `/planograms/${choice.fixtureId}${quickAdjust ? "/adjust" : ""}` : "/tasks";

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title="New task" back={{ href: back, label: choice ? choice.name : "Tasks" }} />
      <NewTaskForm people={people} choices={choices} viewerId={user.id} initial={initial} back={back} />
    </div>
  );
}
