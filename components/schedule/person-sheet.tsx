// The person sheet (0.8.2 spec §6.4): add someone (a store member, or a name only) or change one: name, role label,
// arrival, order, delete. One editor op per Done; Up/Down and Delete are their own ops. A refusal stays in the sheet.

"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { Day } from "@liminal-bloom/scheduler/model";
import { addPerson, deletePerson, movePerson, updatePerson, type Result } from "@liminal-bloom/scheduler/ops";
import { MAX_NAME, MAX_PEOPLE, MAX_ROLE } from "@liminal-bloom/scheduler/limits";
import { fromTimeInput, toTimeInput } from "@liminal-bloom/scheduler/time";

import { Refusal, SheetFrame } from "./sheet-frame";

export type StoreMember = { userId: string; name: string };
type Editor = { edit: (op: (day: Day) => Result) => Result };
export type PersonSheetProps = { editor: Editor; day: Day; close: () => void; /** null = add someone. */ personId: string | null; members: readonly StoreMember[] };

export function PersonSheet({ editor, day, close, personId, members }: PersonSheetProps) {
  const person = personId ? day.people.find((p) => p.id === personId) ?? null : null;
  const adding = person === null;
  const [kind, setKind] = useState<"member" | "name">(members.length > 0 ? "member" : "name");
  const [userId, setUserId] = useState("");
  const [name, setName] = useState(person?.name ?? "");
  const [role, setRole] = useState(person?.roleLabel ?? "");
  const [arrives, setArrives] = useState(person?.arrivesAt == null ? "" : toTimeInput(person.arrivesAt));
  const [refusal, setRefusal] = useState<string[]>([]);
  const onDay = new Set(day.people.flatMap((p) => (p.userId ? [p.userId] : [])));
  const index = person ? day.people.findIndex((p) => p.id === person.id) : -1;

  const run = (op: (d: Day) => Result, then?: () => void) => {
    const result = editor.edit(op);
    if (result.ok) then?.();
    else setRefusal(result.issues);
  };
  const pick = (id: string) => {
    setUserId(id);
    setName(members.find((m) => m.userId === id)?.name ?? "");
  };

  function done() {
    const trimmed = name.trim();
    if (!trimmed) return setRefusal(["Give them a name."]);
    if (adding && kind === "member" && !userId) return setRefusal(["Choose someone in the store, or add a name only."]);
    const arrivesAt = arrives === "" ? null : fromTimeInput(arrives);
    if (arrives !== "" && arrivesAt === null) return setRefusal(["That isn't a time."]);
    const roleLabel = role.trim() === "" ? null : role.trim();
    if (!person) return run((d) => addPerson(d, { id: crypto.randomUUID(), name: trimmed, roleLabel, arrivesAt, userId: kind === "member" ? userId : null }), close);
    if (trimmed === person.name && roleLabel === person.roleLabel && arrivesAt === person.arrivesAt) return close();
    run((d) => updatePerson(d, person.id, { name: trimmed, roleLabel, arrivesAt }), close);
  }

  const full = adding && day.people.length >= MAX_PEOPLE;
  return (
    <SheetFrame title={adding ? "Add person" : person.name} close={close}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); done(); }}>
        {adding && members.length > 0 ? (
          <SegmentedControl label="Who" options={[{ value: "member", label: "Someone in the store" }, { value: "name", label: "A name only" }]} value={kind} onChange={(next) => { setKind(next); setUserId(""); }} />
        ) : null}
        {adding && kind === "member" ? (
          <label className="flex flex-col gap-1 text-sm font-medium">
            Person
            <select className={FIELD_CLASSES} value={userId} onChange={(e) => pick(e.target.value)}>
              <option value="">Choose someone</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId} disabled={onDay.has(m.userId)}>
                  {m.name}{onDay.has(m.userId) ? " (already on this day)" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="flex flex-col gap-1 text-sm font-medium">
          Name
          {person?.userId != null ? <span className="text-xs font-normal text-ink-muted">Taken from their account.</span> : null}
          <input className={FIELD_CLASSES} value={name} maxLength={MAX_NAME} readOnly={person?.userId != null} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Role label
          <input className={FIELD_CLASSES} value={role} maxLength={MAX_ROLE} onChange={(e) => setRole(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Arrives
          <input type="time" step={300} className={FIELD_CLASSES} value={arrives} onChange={(e) => setArrives(e.target.value)} />
        </label>
        {person ? (
          <div className="flex gap-2">
            <Button type="button" variant="secondary" disabled={index <= 0} onClick={() => run((d) => movePerson(d, person.id, index - 1))}>
              <ArrowUp aria-hidden="true" strokeWidth={1.75} className="size-4" /> Move up
            </Button>
            <Button type="button" variant="secondary" disabled={index >= day.people.length - 1} onClick={() => run((d) => movePerson(d, person.id, index + 1))}>
              <ArrowDown aria-hidden="true" strokeWidth={1.75} className="size-4" /> Move down
            </Button>
          </div>
        ) : null}
        {full ? <p className="text-sm text-ink-muted">A day holds up to {MAX_PEOPLE} people.</p> : null}
        <Refusal lines={refusal} />
        <DialogFooter>
          {person ? (
            <Button type="button" variant="danger" onClick={() => run((d) => deletePerson(d, person.id), close)}>
              Delete person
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
