// The address of a schedule view: the Monday of the week, the view, and (Day view) the date.

export type ScheduleView = "week" | "day";

export function scheduleHref({ week, view, day }: { week: string; view: ScheduleView; day?: string }): string {
  const params = new URLSearchParams({ week });
  if (view === "day") {
    params.set("view", "day");
    if (day) params.set("day", day);
  }
  return `/schedule?${params}`;
}
