// The sheets over the schedule (0.8.2 spec §6.2). A server page can't hand a function to a client component, so the
// page renders `ScheduleWithSheets`, a client wrapper that gives ScheduleScreen its `renderSheet`. To add a sheet, add
// a case in `Sheets` below (it gets the SheetContext: opening, close, week, day, editor, taskSource, canEdit).

"use client";

import { ScheduleScreen, type ScheduleScreenProps, type SheetContext } from "./schedule-screen";
import { BlockSheet } from "./block-sheet";

function Sheets({ opening, close, week, day, editor, taskSource, canEdit }: SheetContext) {
  if (!opening || !day || !editor) return null;
  switch (opening.kind) {
    case "block":
    case "new-block": {
      // Tasks already linked to a block this week: the other days as loaded, this day as edited.
      const scheduled = new Set([...week.days.filter((d) => d.id !== day.id).flatMap((d) => d.links), ...day.links].map((l) => l.taskId));
      return <BlockSheet target={opening.kind === "block" ? { blockId: opening.blockId } : { personId: opening.personId, slotId: opening.slotId }} day={day} categories={week.categories} editor={editor} taskSource={taskSource} scheduled={scheduled} canEdit={canEdit} onClose={close} />;
    }
    // S10: the person, time and colours sheets plug in here.
    case "person":
    case "time":
    case "colours":
      return null;
  }
}

export function ScheduleWithSheets(props: Omit<ScheduleScreenProps, "renderSheet">) {
  return <ScheduleScreen {...props} renderSheet={(context) => <Sheets {...context} />} />;
}
