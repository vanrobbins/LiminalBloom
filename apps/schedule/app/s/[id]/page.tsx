// One personal schedule (0.8.4 spec Part B): the week board and day grid. The owner and editors see the controls; a viewer
// reads. Anyone else (or a missing id) gets a 404, so a schedule's existence isn't revealed. `?week=`, `?view=`, `?day=`.

import { asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";

import { isPlanId, planAccess } from "@liminal-bloom/scheduler/plans";
import { schedulePlanShares, schedulePlans, schedules } from "@liminal-bloom/scheduler/schema";
import { loadWeekQueries, type Queries } from "@liminal-bloom/scheduler/server";
import { isDate, weekDates, weekStartOf } from "@liminal-bloom/scheduler/time";

import { LeaveButton } from "@/components/leave-button";
import { PlanScreen } from "@/components/plan-screen";
import { ShareSheet } from "@/components/share-sheet";
import { attachWaitingShares } from "@/lib/attach";
import { getDb } from "@/lib/db";
import { planDeps } from "@/lib/plan-deps";
import { planToday } from "@/lib/plan-today";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const RECENT_DAYS = 14;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const urlDate = (v: string | undefined) => (v && isDate(v) && Number(v.slice(0, 4)) >= 1900 && Number(v.slice(0, 4)) <= 9000 ? v : undefined);

export default async function PlanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const { user } = await requireUser(`/s/${id}`);
  if (!isPlanId(id)) notFound();
  const db = getDb();
  // A confirmed account picks up the shares waiting for its address here (sharing itself never attaches).
  await attachWaitingShares(user);
  const role = await planAccess(db, id, user.id);
  if (!role) notFound();
  const [plan] = await db.select({ name: schedulePlans.name, timeZone: schedulePlans.timeZone }).from(schedulePlans).where(eq(schedulePlans.id, id));
  if (!plan) notFound();

  const shareRows =
    role === "owner"
      ? (await db.select({ email: schedulePlanShares.email, role: schedulePlanShares.role }).from(schedulePlanShares).where(eq(schedulePlanShares.planId, id)).orderBy(asc(schedulePlanShares.email))).map((s) => ({
          email: s.email,
          role: s.role === "editor" ? ("editor" as const) : ("viewer" as const),
        }))
      : [];

  const raw = await searchParams;
  const week = urlDate(first(raw.week));
  const day = urlDate(first(raw.day));
  const view = first(raw.view) === "day" ? "day" : "week";
  const today = planToday(plan.timeZone);
  const canEdit = role !== "viewer";
  const anchor = day ?? week ?? today;

  const deps = planDeps(id, role, { id: user.id, name: user.name || "Someone" });
  const { queries, toWeek } = loadWeekQueries(deps, anchor);
  const recentQuery = db.select({ id: schedules.id, day: schedules.day }).from(schedules).where(eq(schedules.planId, id)).orderBy(desc(schedules.day)).limit(RECENT_DAYS);
  const results = (await deps.run([...queries, recentQuery] as unknown as Queries)) as unknown as unknown[][];
  const loaded = toWeek(results);
  const recent = canEdit ? (results[queries.length] as { id: string; day: string }[]) : [];
  const dates = weekDates(weekStartOf(anchor));
  const selected = day && dates.includes(day) ? day : dates.includes(today) ? today : dates[0];

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="inline-flex min-h-11 items-center text-sm text-ink-muted underline-offset-4 hover:underline">All schedules</Link>
          <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">{plan.name}</h1>
        </div>
        <div data-slot="plan-actions" className="flex items-center gap-2">
          {role === "owner" ? <ShareSheet planId={id} name={plan.name} shares={shareRows} /> : <LeaveButton planId={id} name={plan.name} />}
        </div>
      </div>
      <PlanScreen planId={id} week={loaded} today={today} view={view} date={selected} canEdit={canEdit} recent={recent} userId={user.id} />
    </main>
  );
}
