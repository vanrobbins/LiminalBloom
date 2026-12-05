"use client";

// One block as a coloured rectangle: label, optional time and colour name, linked task count (spec §6.3). A button
// when it has `onClick`, plain text otherwise (the week board). The fill and left border come from the category's hue
// through custom properties; the text is always `text-ink`, and the label always shows, so colour is never the only signal.

import { ListChecks } from "lucide-react";
import type { CSSProperties } from "react";

import { colorsFor, TEXT_CLASS } from "../colors";

export type BlockChipProps = {
  label: string;
  /** Shown before the label ("7:00"). */
  time?: string;
  /** The category's name, shown when there is room. */
  categoryName?: string | null;
  /** Null when the block has no colour. */
  hue: number | null;
  taskCount?: number;
  /** The words a screen reader gets, when they differ from what shows. */
  accessibleName?: string;
  onClick?: () => void;
  className?: string;
  style?: CSSProperties;
};

const LOOK =
  "flex min-w-0 flex-col justify-center gap-0.5 rounded border border-l-4 bg-(color:--block-bg) border-(color:--block-border) px-2 py-1 text-left text-sm dark:bg-(color:--block-bg-dark) dark:border-(color:--block-border-dark)";

export function BlockChip({ label, time, categoryName, hue, taskCount = 0, accessibleName, onClick, className = "", style }: BlockChipProps) {
  const body = (
    <>
      <span className="truncate font-medium">
        {time ? <span className="font-normal tabular-nums">{time} </span> : null}
        {label}
      </span>
      {categoryName ? <span className="truncate text-xs text-ink-muted">{categoryName}</span> : null}
      {taskCount > 0 ? (
        <span className="flex items-center gap-1 text-xs text-ink-muted">
          <ListChecks aria-hidden className="size-3.5" />
          {taskCount === 1 ? "1 task" : `${taskCount} tasks`}
        </span>
      ) : null}
    </>
  );
  const merged = { ...colorsFor(hue), ...style } as CSSProperties;
  if (!onClick) {
    return (
      <span className={`${LOOK} ${TEXT_CLASS} ${className}`} style={merged} aria-label={accessibleName}>
        {body}
      </span>
    );
  }
  // The visible text names the button; when a fuller name is given, a screen reader gets that instead of the body,
  // so the words are the name's content rather than an aria-label that overrides the visible text.
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${LOOK} ${TEXT_CLASS} min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${className}`}
      style={merged}
    >
      {accessibleName ? (
        <>
          <span className="sr-only">{accessibleName}</span>
          <span aria-hidden className="contents">
            {body}
          </span>
        </>
      ) : (
        body
      )}
    </button>
  );
}
