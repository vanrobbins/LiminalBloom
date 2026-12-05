"use client";

// The week board (spec §6.2): read-only. Rows are people from every day of the week, columns Monday to Sunday, each
// cell the person's blocks in time order. Day headers open that day; editors get "New day" on a day with no schedule.

import { blockPeople } from "../grid";
import type { Day, Person, Week } from "../model";
import { dayLabel, formatMinutes, weekDates } from "../time";
import { BlockChip } from "./block-chip";

export type WeekBoardProps = {
  week: Week;
  canEdit: boolean;
  onOpenDay: (date: string) => void;
  onNewDay?: (date: string) => void;
};

const keyOf = (p: Person) => (p.userId ? `user:${p.userId}` : `name:${p.name.trim().toLowerCase()}`);
const STICKY = "sticky left-0 z-10 bg-surface";

/** The week's people once each: store members first, then names only, each by name. */
export function boardPeople(days: Day[]): { key: string; name: string; member: boolean }[] {
  const seen = new Map<string, { key: string; name: string; member: boolean }>();
  for (const day of days)
    for (const p of day.people) if (!seen.has(keyOf(p))) seen.set(keyOf(p), { key: keyOf(p), name: p.name, member: p.userId !== null });
  return [...seen.values()].sort((a, b) => Number(b.member) - Number(a.member) || a.name.localeCompare(b.name));
}

export function WeekBoard({ week, canEdit, onOpenDay, onNewDay }: WeekBoardProps) {
  const dates = weekDates(week.start);
  const byDate = new Map(week.days.map((d) => [d.day, d]));
  const cats = new Map(week.categories.map((c) => [c.id, c]));
  const people = boardPeople(week.days);

  return (
    <div className="overflow-x-auto rounded border border-line bg-surface">
      <table className="w-full min-w-max border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={`${STICKY} min-w-32 border-b border-line px-2 py-2 text-left font-medium`}>
              People
            </th>
            {dates.map((date) => {
              const day = byDate.get(date);
              return (
                <th key={date} scope="col" className="min-w-35 border-b border-line px-2 py-2 text-left font-medium">
                  {day ? (
                    <button type="button" onClick={() => onOpenDay(date)} className="min-h-11 text-left underline underline-offset-4">
                      {dayLabel(date)}
                    </button>
                  ) : (
                    <>
                      <span className="block">{dayLabel(date)}</span>
                      <span className="block font-normal text-ink-muted">No VM time</span>
                      {canEdit && onNewDay ? (
                        <button type="button" onClick={() => onNewDay(date)} className="min-h-11 font-normal underline underline-offset-4" aria-label={`New day for ${dayLabel(date)}`}>
                          New day
                        </button>
                      ) : null}
                    </>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {people.map((row) => (
            <tr key={row.key}>
              <th scope="row" className={`${STICKY} border-b border-line-subtle px-2 py-2 text-left font-medium`}>
                {row.name}
              </th>
              {dates.map((date) => {
                const day = byDate.get(date);
                const mine = day
                  ? day.blocks
                      .filter((b) => blockPeople(day, b).some((p) => keyOf(p) === row.key))
                      .map((b) => ({ b, start: day.slots.find((s) => s.id === b.startSlotId) }))
                      .filter((x): x is { b: typeof x.b; start: NonNullable<typeof x.start> } => x.start !== undefined)
                      .sort((x, y) => x.start.startsAt - y.start.startsAt)
                  : [];
                return (
                  <td key={date} className="border-b border-line-subtle px-1 py-1 align-top">
                    <div className="flex flex-col gap-1">
                      {mine.map(({ b, start }) => {
                        const cat = b.categoryId ? cats.get(b.categoryId) : undefined;
                        return (
                          <BlockChip
                            key={b.id}
                            label={b.label}
                            time={formatMinutes(start.startsAt).replace(/ [AP]M$/, "")}
                            hue={cat ? cat.hue : null}
                            accessibleName={`${formatMinutes(start.startsAt)} ${b.label}`}
                          />
                        );
                      })}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
