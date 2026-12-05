// The task form (0.8.1 spec §4.2, §5.2): Title, Note, For, Assigned to, Due date, Save and Cancel. One column. Used on
// /tasks/new and inside the task sheet for Edit (the sheet scrolls). Checked here for words, and again on the server.

"use client";

import { CalendarX } from "lucide-react";
import { useState } from "react";

import { createTaskAction, updateTaskAction } from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EARLIEST_DUE_DATE } from "@/lib/planograms/types";
import { NOTE_MAX, taskInput } from "@/lib/tasks/schemas";
import type { LinkChoice, Person, TaskLink } from "@/lib/tasks/types";

import { LinkPicker } from "./link-picker";
import { PersonPicker } from "./person-picker";

export type TaskFormValue = { title: string; note: string; link: TaskLink | null; assigneeId: string | null; dueDate: string };

type TaskFormProps = {
  people: readonly Person[];
  choices: readonly LinkChoice[];
  viewerId: string;
  initial: TaskFormValue;
  /** Set when editing: the task and the version the form read. */
  editing?: { id: string; version: number; savedLink: string | null; savedAssignee: string | null };
  onSaved: (id: string | null) => void;
  onCancel: () => void;
};

export function TaskForm({ people, choices, viewerId, initial, editing, onSaved, onCancel }: TaskFormProps) {
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState<{ title?: string; note?: string; general?: string }>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof TaskFormValue>(key: K, next: TaskFormValue[K]) => setValue((v) => ({ ...v, [key]: next }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const input = { title: value.title, note: value.note, link: value.link, assigneeId: value.assigneeId, dueDate: value.dueDate || null };
    const parsed = taskInput.safeParse(input);
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "title" || field === "note") next[field] ??= issue.message;
        else next.general ??= field === "dueDate" ? "Choose a date from 2000 on." : issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const reply = editing ? await updateTaskAction({ ...input, id: editing.id, expectedVersion: editing.version }) : await createTaskAction(input);
      if (reply.status === "saved") onSaved(reply.id ?? editing?.id ?? null);
      else setErrors({ general: reply.message });
    } catch {
      setErrors({ general: "Couldn't save that. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Input label="Title" value={value.title} onChange={(e) => set("title", e.target.value)} error={errors.title} autoComplete="off" />
      <Textarea label="Note" rows={3} value={value.note} onChange={(e) => set("note", e.target.value)} hint={`Optional. ${value.note.length}/${NOTE_MAX}`} error={errors.note} />
      <LinkPicker choices={choices} value={value.link} onChange={(link) => set("link", link)} savedText={editing?.savedLink ?? null} />
      <PersonPicker people={people} viewerId={viewerId} value={value.assigneeId} onChange={(id) => set("assigneeId", id)} savedName={editing?.savedAssignee ?? null} />
      <div className="flex items-end gap-2">
        <Input label="Due date" type="date" min={EARLIEST_DUE_DATE} value={value.dueDate} onChange={(e) => set("dueDate", e.target.value)} className="min-w-0 flex-1" />
        {value.dueDate ? (
          <Button variant="secondary" icon aria-label="Clear due date" onClick={() => set("dueDate", "")}>
            <CalendarX aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Button>
        ) : null}
      </div>
      {errors.general ? (
        <p role="alert" className="text-sm text-danger">
          {errors.general}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={busy} loadingText="Saving…">
          Save
        </Button>
      </div>
    </form>
  );
}
