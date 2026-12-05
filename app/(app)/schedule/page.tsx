// Schedule (0.8.2 spec §6.1): the week board and the day grid. Anyone with `view` reads it; only schedule.edit holds the
// controls. `?week=` (any date, snapped to its Monday), `?view=day`, `?day=`. Today is the store's.

import { z } from "zod";

import { PageHeader } from "@/components/shell/page-header";
import { ScheduleWithSheets } from "@/components/schedule/schedule-sheets";
import { InfoPopover } from "@/components/ui/info-popover";
import { can, requireSwitch } from "@/lib/current-member";
import { loadSchedule } from "@/lib/schedule/load";
import { storeTimezone } from "@/lib/store-settings";
import { storeMembers } from "@/lib/tasks/members";
import { storeToday } from "@/lib/time/format";
import { isUrlDate } from "@/lib/time/url-date";
import { weekDates, weekStartOf } from "@liminal-bloom/scheduler/time";

export const dynamic = "force-dynamic";

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const date = z.string().refine(isUrlDate).optional().catch(undefined);
const query = z.object({ week: date, day: date, view: z.enum(["week", "day"]).catch("week") });
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function SchedulePage({ searchParams }: Params) {
  const member = await requireSwitch("view");
  const raw = await searchParams;
  const q = query.parse({ week: first(raw.week), day: first(raw.day), view: first(raw.view) });
  const today = storeToday(await storeTimezone(member.activeStoreId));
  const canEdit = can(member, "schedule.edit");
  const [data, members] = await Promise.all([loadSchedule(member, q.day ?? q.week ?? today, today, canEdit), canEdit ? storeMembers(member.activeStoreId) : []]);
  const dates = weekDates(weekStartOf(q.day ?? q.week ?? today));
  // The day the Day view shows: the one asked for, else today when it is in this week, else Monday.
  const selected = q.day && dates.includes(q.day) ? q.day : dates.includes(today) ? today : dates[0];

  return (
    <div className="mx-auto w-full max-w-7xl">
      <PageHeader title="Schedule" actions={<InfoPopover term="vmSchedule" />} />
      <ScheduleWithSheets
        {...data}
        today={today}
        view={q.view}
        date={selected}
        canEdit={canEdit}
        canManageTasks={can(member, "tasks.manage")}
        userId={member.user.id}
        members={members}
      />
    </div>
  );
}
