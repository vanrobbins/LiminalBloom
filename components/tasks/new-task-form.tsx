// /tasks/new (0.8.1 spec §5.2): the form on its own page, in a single column. Saving opens the new task in the list; Cancel
// goes back to where the person came from.

"use client";

import { useRouter } from "next/navigation";

import type { LinkChoice, Person } from "@/lib/tasks/types";

import { TaskForm, type TaskFormValue } from "./task-form";

type NewTaskFormProps = { people: readonly Person[]; choices: readonly LinkChoice[]; viewerId: string; initial: TaskFormValue; back: string };

export function NewTaskForm({ people, choices, viewerId, initial, back }: NewTaskFormProps) {
  const router = useRouter();
  return (
    <div className="max-w-xl">
      <TaskForm
        people={people}
        choices={choices}
        viewerId={viewerId}
        initial={initial}
        onSaved={(id) => router.push(id ? `/tasks?open=${id}` : "/tasks")}
        onCancel={() => router.push(back)}
      />
    </div>
  );
}
