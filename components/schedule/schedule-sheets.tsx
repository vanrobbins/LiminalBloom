// The sheets over the schedule (0.8.2 spec §6.2). A server page can't hand a function to a client component, so the
// page renders `ScheduleWithSheets`, a client wrapper that gives ScheduleScreen its `renderSheet`. Each sheet is a case in
// `Sheets` below (SheetContext plus the store's members for the person picker; members load only for editors).

"use client";

import { ScheduleScreen, type ScheduleScreenProps, type SheetContext } from "./schedule-screen";
import { BlockSheet } from "./block-sheet";
import { CategoriesDialog } from "./categories-dialog";
import { PersonSheet } from "./person-sheet";
import { TimeSheet } from "./time-sheet";

type Member = { userId: string; name: string };

function Sheets({ opening, close, week, day, editor, taskSource, canEdit, members }: SheetContext & { members: Member[] }) {
  if (!opening) return null;
  // Colours belong to the store, not a day: they open from the week board too.
  if (opening.kind === "colours") return canEdit ? <CategoriesDialog categories={week.categories} close={close} /> : null;
  if (!day || !editor) return null;
  switch (opening.kind) {
    case "block":
    case "new-block": {
      // Tasks already linked to a block this week: the other days as loaded, this day as edited.
      const scheduled = new Set([...week.days.filter((d) => d.id !== day.id).flatMap((d) => d.links), ...day.links].map((l) => l.taskId));
      return <BlockSheet target={opening.kind === "block" ? { blockId: opening.blockId } : { personId: opening.personId, slotId: opening.slotId }} day={day} categories={week.categories} editor={editor} taskSource={taskSource} scheduled={scheduled} canEdit={canEdit} onClose={close} />;
    }
    case "person":
      return canEdit ? <PersonSheet editor={editor} day={day} close={close} personId={opening.personId} members={members} /> : null;
    case "time":
      return canEdit ? <TimeSheet editor={editor} day={day} close={close} slotId={opening.slotId} /> : null;
  }
}

export function ScheduleWithSheets({ members, ...props }: Omit<ScheduleScreenProps, "renderSheet"> & { members: Member[] }) {
  return <ScheduleScreen {...props} renderSheet={(context) => <Sheets {...context} members={members} />} />;
}
