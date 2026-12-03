// One zone's group in a list, folded behind an arrow (DECISIONS 11-09, A1).
// Shared by the map's "Everything on the map" and /planograms so every zone
// grouping looks and works alike. The header is a button with aria-expanded.
// With `onSelect` (the map's list) the row splits: the arrow button alone folds
// (a fixed "Show X" name; aria-expanded says which), and the heading holds only
// the button that selects the group. The row, not the heading, carries the highlight.

"use client";

import { ChevronRight } from "lucide-react";
import { useId } from "react";

import { Button } from "./button";

type ZoneFoldProps = {
  title: string;
  count: number;
  /** One line under the title, e.g. "2 drafts · 1 overdue". */
  summary?: React.ReactNode;
  open: boolean;
  /** False when there's nothing to fold away (a lone group): the arrow is hidden. */
  canFold?: boolean;
  onToggle: () => void;
  /** Splits the header: the arrow folds, the rest of the row calls this. */
  onSelect?: () => void;
  selected?: boolean;
  /** The one in focus on the map: its row says so with aria-current. */
  current?: boolean;
  action?: React.ReactNode;
  as?: "h2" | "h3" | "h4";
  children: React.ReactNode;
};

export function ZoneFold({ title, count, summary, open, canFold = true, onToggle, onSelect, selected = false, current = false, action, as: Heading = "h2", children }: ZoneFoldProps) {
  const id = useId();
  const split = onSelect !== undefined;
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-1">
      <div data-selected={split ? selected : undefined} className={split ? "group flex items-center gap-1 rounded data-[selected=true]:bg-brand data-[selected=true]:text-on-brand" : "flex items-center gap-1"}>
        {split && canFold ? (
          <Button variant="ghost" icon aria-expanded={open} aria-controls={`${id}-body`} aria-label={`Show ${title}`} onClick={onToggle}>
            <ChevronRight aria-hidden="true" strokeWidth={1.75} className={`size-4 text-ink-muted group-data-[selected=true]:text-on-brand motion-safe:transition-transform motion-safe:duration-(--duration-fast) motion-safe:ease-(--ease-move) ${open ? "rotate-90" : ""}`} />
          </Button>
        ) : null}
        <Heading className="min-w-0 flex-1">
          {split ? (
            <button
              type="button"
              aria-pressed={selected}
              aria-current={current ? "true" : undefined}
              onClick={onSelect}
              className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded px-2 text-left text-ink focus-visible:outline-2 focus-visible:outline-ink aria-pressed:text-on-brand"
            >
              <span id={`${id}-title`} className="min-w-0 font-medium wrap-break-word">
                {title}
              </span>
              <span className="ml-auto shrink-0 pl-2 text-sm tabular-nums opacity-80">{count}</span>
            </button>
          ) : canFold ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={`${id}-body`}
              onClick={onToggle}
              className="flex min-h-11 w-full items-center gap-2 rounded px-2 text-left focus-visible:outline-2 focus-visible:outline-ink"
            >
              <ChevronRight aria-hidden="true" strokeWidth={1.75} className={`size-4 shrink-0 text-ink-muted motion-safe:transition-transform motion-safe:duration-(--duration-fast) motion-safe:ease-(--ease-move) ${open ? "rotate-90" : ""}`} />
              <span id={`${id}-title`} className="min-w-0 font-medium text-ink wrap-break-word">
                {title}
              </span>
              <span className="ml-auto shrink-0 pl-2 text-sm text-ink-muted tabular-nums">{count}</span>
            </button>
          ) : (
            <span className="flex min-h-11 w-full items-center gap-2 px-2">
              <span id={`${id}-title`} className="min-w-0 font-medium text-ink wrap-break-word">
                {title}
              </span>
              <span className="ml-auto shrink-0 pl-2 text-sm text-ink-muted tabular-nums">{count}</span>
            </span>
          )}
        </Heading>
        {action}
      </div>
      {summary ? <p className={`text-sm text-ink-muted ${split ? (canFold ? "pl-14" : "pl-2") : canFold ? "pl-8" : "pl-2"}`}>{summary}</p> : null}
      {open ? <div id={`${id}-body`}>{children}</div> : null}
    </section>
  );
}
