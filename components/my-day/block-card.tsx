// One of the viewer's blocks (0.8.3 spec §6): time range, label, category tint (package colors, text stays ink), a Now chip,
// who they are with, the note, and the linked tasks.

import type { CSSProperties } from "react";

import type { MyDayBlock } from "@/lib/my-day/types";
import { colorsFor, TEXT_CLASS } from "@liminal-bloom/scheduler/colors";
import { formatRange } from "@liminal-bloom/scheduler/time";

import { TaskCheck } from "./task-check";

export const andList = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

export const withWords = (b: Pick<MyDayBlock, "wholeTeam" | "others">): string =>
  b.wholeTeam ? "With the whole team" : b.others.length > 0 ? `With ${andList(b.others)}` : "On your own";

export function BlockCard({ block, today, viewerId, canManage }: { block: MyDayBlock; today: string; viewerId: string; canManage: boolean }) {
  const who = withWords(block);
  return (
    <li
      data-block={block.id}
      style={colorsFor(block.category?.hue ?? null) as CSSProperties}
      className={`rounded border border-l-4 bg-(color:--block-bg) border-(color:--block-border) p-3 dark:bg-(color:--block-bg-dark) dark:border-(color:--block-border-dark) ${TEXT_CLASS}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="tabular-nums">{formatRange(block.startsAt, block.endsAt)}</span>
        {block.now ? <span className="rounded-full bg-brand px-2.5 py-0.5 text-sm font-medium text-on-brand">Now</span> : null}
        {block.category ? <span className="text-sm text-ink-muted">{block.category.name}</span> : null}
      </div>
      <p className="font-medium wrap-break-word">{block.label}</p>
      <p className="text-sm text-ink-muted wrap-break-word">{who}</p>
      {block.note ? <p className="text-sm wrap-break-word">{block.note}</p> : null}
      {block.tasks.length > 0 ? (
        <ul className="mt-2 divide-y divide-line-subtle" aria-label="Tasks">
          {block.tasks.map((item) => (
            <li key={item.task.id}>
              <TaskCheck item={item} today={today} viewerId={viewerId} canManage={canManage} />
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
