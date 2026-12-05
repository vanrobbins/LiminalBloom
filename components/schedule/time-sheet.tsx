// The time sheet (0.8.2 spec §6.4): add a time or retime one ("7:00–7:30 AM", 5-minute steps), or delete it after a
// confirmation that names the blocks it changes. One editor op per Done. A refusal stays in the sheet.

"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { blockExtent } from "@liminal-bloom/scheduler/grid";
import { DAY_MINUTES, MAX_SLOTS, STEP_MINUTES } from "@liminal-bloom/scheduler/limits";
import type { Day } from "@liminal-bloom/scheduler/model";
import { addSlot, deleteSlot, retimeSlot, type Result } from "@liminal-bloom/scheduler/ops";
import { formatRange, fromTimeInput, isStep, toTimeInput } from "@liminal-bloom/scheduler/time";

import { Refusal, SheetFrame } from "./sheet-frame";

type Editor = { edit: (op: (day: Day) => Result) => Result };
export type TimeSheetProps = { editor: Editor; day: Day; close: () => void; /** null = add a time. */ slotId: string | null };

/** What deleting a time does to each block it touches, in words (the rule of `deleteSlot`). */
export function deleteEffects(day: Day, slotId: string): string[] {
  const at = day.slots.findIndex((s) => s.id === slotId);
  if (at < 0) return [];
  const next = day.slots[at + 1] ?? day.slots[at - 1];
  return day.blocks.flatMap((b) => {
    const e = blockExtent(day, b);
    if (!e || e.to < at) return [];
    const name = `"${b.label || "A block"}"`;
    if (!next) return [`${name} is deleted.`];
    if (e.from === at) return [b.span > 1 ? `${name} starts at ${formatRange(next.startsAt, next.endsAt)} and is one time shorter.` : `${name} moves to ${formatRange(next.startsAt, next.endsAt)}.`];
    return e.from < at ? [`${name} is one time shorter.`] : [];
  });
}

export function TimeSheet({ editor, day, close, slotId }: TimeSheetProps) {
  const slot = slotId ? day.slots.find((s) => s.id === slotId) ?? null : null;
  const adding = slot === null;
  const last = day.slots[day.slots.length - 1];
  const from = slot?.startsAt ?? last?.endsAt ?? 420;
  const [starts, setStarts] = useState(toTimeInput(from));
  const [ends, setEnds] = useState(toTimeInput(slot?.endsAt ?? Math.min(from + 30, DAY_MINUTES - STEP_MINUTES)));
  const [confirming, setConfirming] = useState(false);
  const [refusal, setRefusal] = useState<string[]>([]);

  const run = (op: (d: Day) => Result) => {
    const result = editor.edit(op);
    if (result.ok) close();
    else setRefusal(result.issues);
  };

  function done() {
    const a = fromTimeInput(starts);
    const b = fromTimeInput(ends);
    if (a === null || b === null) return setRefusal(["Enter a start and an end time."]);
    if (!isStep(a) || !isStep(b)) return setRefusal([`Times go in ${STEP_MINUTES}-minute steps.`]);
    if (b <= a) return setRefusal(["A time has to end after it starts."]);
    if (slot) return a === slot.startsAt && b === slot.endsAt ? close() : run((d) => retimeSlot(d, slot.id, a, b));
    run((d) => addSlot(d, { id: crypto.randomUUID(), startsAt: a, endsAt: b }));
  }

  if (slot && confirming) {
    const effects = deleteEffects(day, slot.id);
    return (
      <SheetFrame title={`Delete ${formatRange(slot.startsAt, slot.endsAt)}?`} close={close}>
        <div className="flex flex-col gap-3">
          {effects.length > 0 ? (
            <ul className="list-disc pl-5 text-sm">
              {effects.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">No blocks use this time.</p>
          )}
          <Refusal lines={refusal} />
          <DialogFooter>
            <Button variant="secondary" autoFocus onClick={() => { setConfirming(false); setRefusal([]); }}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => run((d) => deleteSlot(d, slot.id))}>
              Delete time
            </Button>
          </DialogFooter>
        </div>
      </SheetFrame>
    );
  }

  const full = adding && day.slots.length >= MAX_SLOTS;
  return (
    <SheetFrame title={slot ? formatRange(slot.startsAt, slot.endsAt) : "Add time"} close={close}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); done(); }}>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Starts
          <input type="time" step={STEP_MINUTES * 60} className={FIELD_CLASSES} value={starts} onChange={(e) => setStarts(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Ends
          <input type="time" step={STEP_MINUTES * 60} className={FIELD_CLASSES} value={ends} onChange={(e) => setEnds(e.target.value)} />
        </label>
        {full ? <p className="text-sm text-ink-muted">A day holds up to {MAX_SLOTS} times.</p> : null}
        <Refusal lines={refusal} />
        <DialogFooter>
          {slot ? (
            <Button type="button" variant="danger" onClick={() => { setRefusal([]); setConfirming(true); }}>
              Delete time
            </Button>
          ) : null}
          <Button type="submit" disabled={full}>
            Done
          </Button>
        </DialogFooter>
      </form>
    </SheetFrame>
  );
}
