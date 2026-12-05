// The block sheet (0.8.2 spec §6.2): a bottom sheet on a phone, a dialog from 768 px. The fields are a draft; Done
// applies them as ONE editor op (update or add, plus the task links), so one Undo takes it all back. A refusal shows
// in words and keeps the sheet open. Delete block asks first, Cancel focused. Readers get the same facts, read only.

"use client";

import { useId, useState } from "react";

import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import { NumberStepper } from "@/components/ui/number-stepper";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { Textarea } from "@/components/ui/textarea";
import { blockPeople, whyNotFree } from "@liminal-bloom/scheduler/grid";
import { MAX_LABEL, MAX_NOTE, MAX_SPAN } from "@liminal-bloom/scheduler/limits";
import type { Block, Category, Day, ScheduleTaskSource } from "@liminal-bloom/scheduler/model";
import { addBlock, deleteBlock, link, unlink, updateBlock, type Result } from "@liminal-bloom/scheduler/ops";
import type { useDayEditor } from "@liminal-bloom/scheduler/react";
import { formatRange } from "@liminal-bloom/scheduler/time";

import { ColourField, WhoField } from "./block-who";
import { TaskLinks } from "./task-links";

export type BlockTarget = { blockId: string } | { personId: string; slotId: string };

type BlockSheetProps = {
  target: BlockTarget;
  day: Day;
  categories: readonly Category[];
  editor: Pick<ReturnType<typeof useDayEditor>, "edit">;
  taskSource: ScheduleTaskSource;
  /** Task ids already linked to a block this week. */
  scheduled: ReadonlySet<string>;
  canEdit: boolean;
  onClose: () => void;
};

const chain = (day: Day, steps: ((d: Day) => Result)[]): Result => {
  let now = day;
  for (const step of steps) {
    const r = step(now);
    if (!r.ok) return r;
    now = r.day;
  }
  return { ok: true, day: now };
};

export function BlockSheet({ target, day, categories, editor, taskSource, scheduled, canEdit, onClose }: BlockSheetProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  const existing = "blockId" in target ? day.blocks.find((b) => b.id === target.blockId) : undefined;
  if ("blockId" in target && !existing) return null;
  const title = existing ? existing.label || "Block" : "New block";
  const form = <BlockForm key={existing?.id ?? "new"} target={target} existing={existing} day={day} categories={categories} editor={editor} taskSource={taskSource} scheduled={scheduled} canEdit={canEdit} onClose={onClose} />;
  const change = (open: boolean) => (open ? null : onClose());
  return phone ? (
    <BottomSheet open onOpenChange={change} title={title}>
      {form}
    </BottomSheet>
  ) : (
    <Dialog open onOpenChange={change} title={title}>
      {form}
    </Dialog>
  );
}

function BlockForm({ target, existing, day, categories, editor, taskSource, scheduled, canEdit, onClose }: BlockSheetProps & { existing: Block | undefined }) {
  const [newId] = useState(() => crypto.randomUUID());
  const startedAt = "slotId" in target ? target.slotId : (existing as Block).startSlotId;
  const [label, setLabel] = useState(existing?.label ?? "");
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [wholeTeam, setWholeTeam] = useState(existing?.wholeTeam ?? false);
  const [people, setPeople] = useState<Set<string>>(new Set(existing ? existing.personIds : "personId" in target ? [target.personId] : []));
  const [slotId, setSlotId] = useState(startedAt);
  const [span, setSpan] = useState(existing?.span ?? 1);
  const [note, setNote] = useState(existing?.note ?? "");
  const [linked, setLinked] = useState<string[]>(existing ? day.links.filter((l) => l.blockId === existing.id).map((l) => l.taskId) : []);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const labelId = useId();
  const startId = useId();

  const from = Math.max(0, day.slots.findIndex((s) => s.id === slotId));
  const last = Math.min(day.slots.length - 1, from + span - 1);
  const why = (p: Day["people"][number]) => whyNotFree(day, p, from, span, existing?.id);
  const personIds = day.people.filter((p) => people.has(p.id) && why(p) === null).map((p) => p.id);
  const draft: Block = { id: existing?.id ?? newId, startSlotId: slotId, span, label: label.trim(), note: note.trim() === "" ? null : note.trim(), categoryId, wholeTeam, personIds: wholeTeam ? [] : personIds };
  const names = new Set(blockPeople(day, draft).map((p) => p.name));
  const before = existing ? day.links.filter((l) => l.blockId === existing.id).map((l) => l.taskId) : [];

  function done() {
    const { id, ...patch } = draft;
    const steps = [
      (d: Day) => (existing ? updateBlock(d, id, patch) : addBlock(d, draft)),
      ...before.filter((t) => !linked.includes(t)).map((t) => (d: Day) => unlink(d, id, t)),
      ...linked.filter((t) => !before.includes(t)).map((t) => (d: Day) => link(d, id, t)),
    ];
    const result = editor.edit((d) => chain(d, steps));
    if (result.ok) onClose();
    else setRefusal(result.issues.join(" "));
  }

  if (confirming && existing) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-ink">Delete &ldquo;{existing.label}&rdquo;? Its task links go; the tasks stay.</p>
        <DialogFooter>
          <Button variant="secondary" autoFocus onClick={() => setConfirming(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              editor.edit((d) => deleteBlock(d, existing.id));
              onClose();
            }}
          >
            Delete block
          </Button>
        </DialogFooter>
      </div>
    );
  }

  const range = formatRange(day.slots[from]?.startsAt ?? 0, day.slots[last]?.endsAt ?? 0);
  if (!canEdit) {
    const category = categories.find((c) => c.id === existing?.categoryId);
    return (
      <div className="flex flex-col gap-3">
        <p className="text-ink">{range}</p>
        {category ? <p className="text-ink-muted">{category.name}</p> : null}
        <p className="text-ink">{wholeTeam ? "Whole team" : [...names].join(", ") || "No one"}</p>
        {existing?.note ? <p className="whitespace-pre-wrap text-ink">{existing.note}</p> : null}
        <TaskLinks source={taskSource} linked={linked} scheduled={scheduled} memberNames={names} readOnly onChange={() => {}} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        done();
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={labelId} className="text-sm text-ink">
          Label
        </label>
        <input id={labelId} className={FIELD_CLASSES} value={label} maxLength={MAX_LABEL} onChange={(e) => setLabel(e.target.value)} />
      </div>
      <ColourField categories={categories} value={categoryId} onChange={setCategoryId} />
      <WhoField
        people={day.people}
        wholeTeam={wholeTeam}
        selected={new Set(personIds)}
        why={why}
        onWholeTeam={setWholeTeam}
        onToggle={(id) => setPeople((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set(s).add(id)))}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={startId} className="text-sm text-ink">
          Starts
        </label>
        <select
          id={startId}
          className={FIELD_CLASSES}
          value={slotId}
          onChange={(e) => {
            setSlotId(e.target.value);
            setSpan((s) => Math.min(s, day.slots.length - day.slots.findIndex((x) => x.id === e.target.value)));
          }}
        >
          {day.slots.map((s) => (
            <option key={s.id} value={s.id}>
              {formatRange(s.startsAt, s.endsAt)}
            </option>
          ))}
        </select>
      </div>
      <NumberStepper label="Length" value={span} min={1} max={Math.min(MAX_SPAN, day.slots.length - from)} format={(n) => (n === 1 ? "1 time" : <>{n} times · <span className="whitespace-nowrap">{range}</span></>)} onChange={setSpan} />
      <Textarea label="Note" rows={3} value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} />
      <TaskLinks source={taskSource} linked={linked} scheduled={scheduled} memberNames={names} readOnly={false} onChange={setLinked} />
      {refusal ? (
        <p role="alert" className="text-sm text-danger">
          {refusal}
        </p>
      ) : null}
      <DialogFooter>
        {existing ? (
          <Button variant="danger" className="mr-auto" onClick={() => setConfirming(true)}>
            Delete block
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">Done</Button>
      </DialogFooter>
    </form>
  );
}
