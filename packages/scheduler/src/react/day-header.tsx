// Above the day grid (0.8.2 spec §6.2): the day's title, the priorities line (up to 200 characters, one edit when you
// leave the field) and the Undo / Redo bar. Ctrl/Cmd+Z is the editor hook's; these are the same calls as buttons.

"use client";

import { Redo2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { MAX_PRIORITIES } from "@liminal-bloom/scheduler/limits";
import type { Day } from "@liminal-bloom/scheduler/model";
import { dayLabel } from "@liminal-bloom/scheduler/time";

export type DayHeaderEditor = { day: Day; setPriorities: (text: string) => unknown; undo: () => unknown; redo: () => unknown; canUndo: boolean; canRedo: boolean };

export function DayHeader({ editor, canEdit, myDayHref = null }: { editor: DayHeaderEditor; canEdit: boolean; myDayHref?: string | null }) {
  const current = editor.day.priorities ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? current;
  const commit = () => {
    if (draft !== null && draft !== current) editor.setPriorities(draft);
    setDraft(null);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{dayLabel(editor.day.day)}</h3>
        {myDayHref ? (
          <Button asChild variant="secondary">
            <Link href={myDayHref}>My Day</Link>
          </Button>
        ) : null}
        {canEdit ? (
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" disabled={!editor.canUndo} onClick={() => editor.undo()}>
              <Undo2 aria-hidden="true" strokeWidth={1.75} className="size-4" /> Undo
            </Button>
            <Button variant="secondary" disabled={!editor.canRedo} onClick={() => editor.redo()}>
              <Redo2 aria-hidden="true" strokeWidth={1.75} className="size-4" /> Redo
            </Button>
          </div>
        ) : null}
      </div>
      {canEdit ? (
        <label className="flex flex-col gap-1 text-sm font-medium">
          Priorities
          <input className={FIELD_CLASSES} value={shown} maxLength={MAX_PRIORITIES} placeholder="What matters most today" onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        </label>
      ) : current ? (
        <p className="text-sm"><span className="font-medium">Priorities:</span> {current}</p>
      ) : null}
    </div>
  );
}
