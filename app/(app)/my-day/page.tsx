// My Day (0.8.3 spec §6): the session user's own day. `?day=` is the only parameter; no URL value picks a person.

import { z } from "zod";

import { MyDayScreen } from "@/components/my-day/my-day-screen";
import { PageHeader } from "@/components/shell/page-header";
import { can } from "@/lib/access/can";
import { requireSwitch } from "@/lib/current-member";
import { loadMyDay } from "@/lib/my-day/queries";
import { storeTimezone } from "@/lib/store-settings";
import { storeToday } from "@/lib/time/format";
import { isUrlDate } from "@/lib/time/url-date";
import { nowMinutes } from "@liminal-bloom/scheduler/time";

export const dynamic = "force-dynamic";

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const dayParam = z.string().refine(isUrlDate).optional().catch(undefined);

export default async function MyDayPage({ searchParams }: Params) {
  const member = await requireSwitch("view");
  const raw = await searchParams;
  const asked = dayParam.parse(Array.isArray(raw.day) ? raw.day[0] : raw.day);
  const zone = await storeTimezone(member.activeStoreId);
  const now = new Date();
  const today = storeToday(zone, now);
  const view = await loadMyDay(member.activeStoreId, { id: member.user.id, name: member.user.name }, asked ?? today, today, nowMinutes(zone, now));

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title="My Day" />
      <MyDayScreen view={view} viewerId={member.user.id} canManage={can(member, "tasks.manage")} />
    </div>
  );
}
