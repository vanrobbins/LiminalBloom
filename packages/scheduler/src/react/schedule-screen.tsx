// /schedule (0.8.2 spec §6.1): week navigation, Week | Day from 768 px, day buttons on a phone, the week board or the
// day grid, and the editors' extras. Everything on the page is a link in the address (`?week=`, `?view=`, `?day=`).
//
// Sheets are not built here: `renderSheet` is the seam (S9 gives it the block, person, time and colours sheets). The
// screen holds what is open (`Opening`) and hands it, the `editor` of the shown day (null on the week board and for a
// reader), and a `close`; opening is a call on `open` from the grid, the board or the ⋯ menu. `DayHeader` (priorities line,
// Undo/Redo) sits at the top of `DayView`.

"use client";

import { ChevronLeft, ChevronRight, Ellipsis, Palette, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { useMediaQuery, PHONE_QUERY } from "@liminal-bloom/ui/use-media-query";
import { Button } from "@liminal-bloom/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@liminal-bloom/ui/dropdown-menu";
import { SegmentedControl } from "@liminal-bloom/ui/segmented-control";

import type { Day, ScheduleTaskSource, Week } from "../model";
import { addDays, dayLabel } from "../time";
import { DayHeader } from "./day-header";
import { DayPicker } from "./day-picker";
import { DeleteDayDialog } from "./delete-day-dialog";
import { useScheduleHost } from "./host";
import { NewDayPanel, type RecentDay } from "./new-day-panel";
import { SaveState } from "./save-state";
import { ScheduleGrid } from "./schedule-grid";
import { scheduleHref, type ScheduleView } from "./schedule-href";
import { useDayEditor } from "./use-day-editor";
import { WeekBoard } from "./week-board";

/** What is open over the page: a block (or a new one at a person and a time), a person (null = add), a time (null = add), the colours. */
export type Opening =
  | { kind: "block"; blockId: string }
  | { kind: "new-block"; personId: string; slotId: string }
  | { kind: "person"; personId: string | null }
  | { kind: "time"; slotId: string | null }
  | { kind: "colours" };

export type DayEditor = ReturnType<typeof useDayEditor>;
/** What the sheets read of the app's coverage: the open tasks nothing schedules yet. */
export type Coverage = { tasks: readonly { id: string; dueDate: string }[] };

export type SheetContext = { opening: Opening | null; close: () => void; week: Week; day: Day | null; editor: DayEditor | null; taskSource: ScheduleTaskSource; canEdit: boolean; coverage: Coverage | null };

export type ScheduleScreenProps = {
  week: Week;
  today: string;
  view: ScheduleView;
  /** The day the Day view shows. */
  date: string;
  canEdit: boolean;
  taskSource: ScheduleTaskSource;
  coverage: Coverage | null;
  recent: readonly RecentDay[];
  userId: string;
  /** The app's own panel under the toolbar (Liminal Bloom: tasks not scheduled yet). */
  notScheduled?: ReactNode;
  renderSheet?: (context: SheetContext) => ReactNode;
};

type DayViewProps = {
  day: Day; week: Week; canEdit: boolean; taskSource: ScheduleTaskSource; coverage: Coverage | null; opening: Opening | null; open: (opening: Opening | null) => void;
  deleting: boolean; onDeleting: (deleting: boolean) => void; onChanged: () => void; renderSheet?: ScheduleScreenProps["renderSheet"]; myDayHref: string | null;
};

function DayView({ day, week, canEdit, taskSource, coverage, opening, open, deleting, onDeleting, onChanged, renderSheet, myDayHref }: DayViewProps) {
  const { saveDay } = useScheduleHost().actions;
  const editor = useDayEditor(day, { save: (changes, expectedVersion) => saveDay({ dayId: day.id, expectedVersion, ...changes }), taskSource, onRefused: onChanged });
  // A colour deleted in the Colours dialog: blocks open in this editor stop naming it.
  const { dropCategories } = editor;
  useEffect(() => dropCategories(new Set(week.categories.map((c) => c.id))), [dropCategories, week.categories]);
  return (
    <div className="flex flex-col gap-3">
      <DayHeader editor={editor} canEdit={canEdit} myDayHref={myDayHref} />
      {canEdit ? <SaveState status={editor.status} notice={editor.notice} onDismissNotice={editor.dismissNotice} /> : null}
      <ScheduleGrid
        day={editor.day}
        categories={week.categories}
        canEdit={canEdit}
        onOpenBlock={(blockId) => open({ kind: "block", blockId })}
        onAddBlock={canEdit ? (personId, slotId) => open({ kind: "new-block", personId, slotId }) : undefined}
        onOpenPerson={canEdit ? (personId) => open({ kind: "person", personId }) : undefined}
        onOpenTime={canEdit ? (slotId) => open({ kind: "time", slotId }) : undefined}
        onAddPerson={canEdit ? () => open({ kind: "person", personId: null }) : undefined}
        onAddTime={canEdit ? () => open({ kind: "time", slotId: null }) : undefined}
      />
      {renderSheet?.({ opening, close: () => open(null), week, day: editor.day, editor, taskSource, canEdit, coverage })}
      {deleting ? <DeleteDayDialog day={editor.day} open onOpenChange={onDeleting} onDeleted={onChanged} /> : null}
    </div>
  );
}

export function ScheduleScreen({ week, today, view, date, canEdit, taskSource, coverage, recent, userId, notScheduled, renderSheet }: ScheduleScreenProps) {
  const router = useRouter();
  const phone = useMediaQuery(PHONE_QUERY);
  const [opening, open] = useState<Opening | null>(null);
  const [deleting, setDeleting] = useState(false);
  const shown: ScheduleView = phone ? "day" : view;
  const day = week.days.find((d) => d.day === date) ?? null;
  const go = (next: { week?: string; view?: ScheduleView; day?: string }) => router.push(scheduleHref({ week: next.week ?? week.start, view: next.view ?? shown, day: next.day }));
  const thisWeek = week.start <= today && today <= addDays(week.start, 6);
  const weekTitle = `${dayLabel(week.start).split(", ")[1]}–${dayLabel(addDays(week.start, 6)).split(", ")[1]}`;
  // The sheet seam where no day grid is shown (the board, an empty day): no editor, so only the colours can open.
  const sheets = shown === "week" || !day ? renderSheet?.({ opening, close: () => open(null), week, day: null, editor: null, taskSource, canEdit, coverage }) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button icon variant="secondary" aria-label="Previous week" onClick={() => go({ week: addDays(week.start, -7), day: shown === "day" ? addDays(date, -7) : undefined })}>
          <ChevronLeft aria-hidden="true" strokeWidth={1.75} className="size-5" />
        </Button>
        <h2 className="min-w-24 text-center font-medium tabular-nums">{weekTitle}</h2>
        <Button icon variant="secondary" aria-label="Next week" onClick={() => go({ week: addDays(week.start, 7), day: shown === "day" ? addDays(date, 7) : undefined })}>
          <ChevronRight aria-hidden="true" strokeWidth={1.75} className="size-5" />
        </Button>
        {thisWeek ? null : (
          <Button variant="secondary" onClick={() => go({ week: today, day: shown === "day" ? today : undefined })}>
            This week
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {phone ? null : (
            <SegmentedControl label="View" options={[{ value: "week", label: "Week" }, { value: "day", label: "Day" }]} value={shown} onChange={(next) => go({ view: next, day: next === "day" ? date : undefined })} />
          )}
          {canEdit ? (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button icon variant="secondary" aria-label="More for the schedule">
                  <Ellipsis aria-hidden="true" strokeWidth={1.75} className="size-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => open({ kind: "colours" })}>
                  <Palette aria-hidden="true" strokeWidth={1.75} className="size-4" />
                  Colours
                </DropdownMenuItem>
                {shown === "day" && day ? (
                  <DropdownMenuItem className="text-danger" onSelect={() => setDeleting(true)}>
                    <Trash2 aria-hidden="true" strokeWidth={1.75} className="size-4" />
                    Delete day
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {notScheduled}

      {shown === "day" ? (
        <>
          <DayPicker weekStart={week.start} today={today} selected={date} scheduled={new Set(week.days.map((d) => d.day))} onSelect={(next) => go({ view: "day", day: next })} />
          {day ? (
            <DayView key={`${day.id}:${day.version}`} day={day} week={week} canEdit={canEdit} taskSource={taskSource} coverage={coverage} opening={opening} open={open} deleting={deleting} onDeleting={setDeleting} onChanged={() => router.refresh()} renderSheet={renderSheet} myDayHref={day && day.people.some((p) => p.userId === userId) ? `/my-day?day=${day.day}` : null} />
          ) : canEdit ? (
            <NewDayPanel date={date} recent={recent} onCreated={() => router.refresh()} />
          ) : (
            <p className="text-ink-muted">No VM time on {dayLabel(date)}.</p>
          )}
        </>
      ) : (
        <WeekBoard week={week} canEdit={canEdit} onOpenDay={(next) => go({ view: "day", day: next })} onNewDay={(next) => go({ view: "day", day: next })} />
      )}
      {sheets}
    </div>
  );
}
