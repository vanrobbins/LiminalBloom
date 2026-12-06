// The corner bar's ⋯ (0.7.0.5): Set or Change due date, which opens the date
// editor, Version history and, once a draft has been sent for review, Review history. Nothing to offer (no publish switch, never
// published) and there is no ⋯.

"use client";

import { CalendarDays, ClipboardCheck, ClipboardList, Ellipsis, History, Keyboard, WandSparkles } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { DueDateEditor } from "./due-date-editor";
import { ReviewHistory } from "./review-history";

const ICON = {
  "aria-hidden": true,
  strokeWidth: 1.75,
  className: "size-4",
} as const;

type CornerMenuProps = {
  fixtureId: string;
  dueDate: string | null;
  canSetDueDate: boolean;
  hasHistory: boolean;
  /** The planogram's draft has been sent for review at least once. */
  hasReviews?: boolean;
  /** The desktop builder: Keyboard shortcuts. */
  onShortcuts?: () => void;
  /** tasks.manage: Add task, to /tasks/new with this planogram prefilled. */
  addTaskHref?: string | null;
  /** Auto-Build, in the menu only under 375 px wide, where the bar has no room for its button. */
  onAutoBuild?: () => void;
};

export function CornerMenu({ fixtureId, dueDate, canSetDueDate, hasHistory, hasReviews = false, onShortcuts, addTaskHref = null, onAutoBuild }: CornerMenuProps) {
  const [editing, setEditing] = useState(false);
  const [reviews, setReviews] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  if (!canSetDueDate && !hasHistory && !hasReviews && !onShortcuts && !addTaskHref && !onAutoBuild) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={more} variant="secondary" icon aria-label="More actions">
            <Ellipsis aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="bottom" align="end">
          {onAutoBuild ? (
            <DropdownMenuItem className="min-[375px]:hidden" onSelect={onAutoBuild}>
              <WandSparkles {...ICON} />
              Auto-Build
            </DropdownMenuItem>
          ) : null}
          {canSetDueDate ? (
            <DropdownMenuItem onSelect={() => setEditing(true)}>
              <CalendarDays {...ICON} />
              {dueDate ? "Change due date" : "Set due date"}
            </DropdownMenuItem>
          ) : null}
          {addTaskHref ? (
            <DropdownMenuItem asChild>
              <Link href={addTaskHref}>
                <ClipboardList {...ICON} />
                Add task
              </Link>
            </DropdownMenuItem>
          ) : null}
          {hasHistory ? (
            <DropdownMenuItem asChild>
              <Link href={`/planograms/${fixtureId}/history`}>
                <History {...ICON} />
                Version history
              </Link>
            </DropdownMenuItem>
          ) : null}
          {hasReviews ? (
            <DropdownMenuItem onSelect={() => setReviews(true)}>
              <ClipboardCheck {...ICON} />
              Review history
            </DropdownMenuItem>
          ) : null}
          {onShortcuts ? (
            <DropdownMenuItem onSelect={onShortcuts}>
              <Keyboard {...ICON} />
              Keyboard shortcuts
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {hasReviews ? (
        <ReviewHistory
          open={reviews}
          onOpenChange={setReviews}
          fixtureId={fixtureId}
          adjustmentId={null}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            more.current?.focus();
          }}
        />
      ) : null}
      {canSetDueDate ? (
        <DueDateEditor
          fixtureId={fixtureId}
          dueDate={dueDate}
          open={editing}
          onOpenChange={setEditing}
          // The menu item it opened from is gone: focus goes back to the ⋯.
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            more.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}
