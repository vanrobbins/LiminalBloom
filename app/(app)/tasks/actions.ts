"use server";

// Task actions (0.8.1 spec §4, §7). Create, change and delete hold tasks.manage; start and complete hold view, and the
// write then checks the assignee-or-manager rule against the row at the moment of the write. Input is parsed here; the
// store and the person acting come from the session, never the request (CODESTYLE rule 8).

import { can } from "@/lib/access/can";
import { requireSwitchForAction, type Member } from "@/lib/current-member";
import { completeTask } from "@/lib/tasks/complete";
import { completeInput, deleteInput, stepInput, taskInput, updateInput } from "@/lib/tasks/schemas";
import type { TaskActor } from "@/lib/tasks/types";
import { createTask, deleteTask, startTask, updateTask } from "@/lib/tasks/write";
import { TASK_WORDS } from "@/lib/tasks/words";

export type TaskReply = { status: "saved"; id?: string } | { status: "refused"; message: string } | { status: "forbidden"; message: string };

const RELOAD = "Couldn't save that. Reload and try again.";

const actorOf = ({ member }: { member: Member }): TaskActor => ({ id: member.user.id, name: member.user.name || member.user.email, manages: can(member, "tasks.manage") });

export async function createTaskAction(input: unknown): Promise<TaskReply> {
  const check = await requireSwitchForAction("tasks.manage");
  if (check.status === "forbidden") return { status: "forbidden", message: TASK_WORDS.cantCreate };
  const parsed = taskInput.safeParse(input);
  if (!parsed.success) return { status: "refused", message: parsed.error.issues[0]?.message ?? RELOAD };
  return createTask(check.member.activeStoreId, actorOf(check), parsed.data);
}

export async function updateTaskAction(input: unknown): Promise<TaskReply> {
  const check = await requireSwitchForAction("tasks.manage");
  if (check.status === "forbidden") return { status: "forbidden", message: TASK_WORDS.cantChange };
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return { status: "refused", message: parsed.error.issues[0]?.message ?? RELOAD };
  const { id, expectedVersion, ...fields } = parsed.data;
  return updateTask(check.member.activeStoreId, actorOf(check), id, expectedVersion, taskInput.parse(fields));
}

export async function deleteTaskAction(input: unknown): Promise<TaskReply> {
  const check = await requireSwitchForAction("tasks.manage");
  if (check.status === "forbidden") return { status: "forbidden", message: TASK_WORDS.cantChange };
  const parsed = deleteInput.safeParse(input);
  if (!parsed.success) return { status: "refused", message: RELOAD };
  return deleteTask(check.member.activeStoreId, actorOf(check), parsed.data.id, parsed.data.expectedVersion);
}

export async function startTaskAction(input: unknown): Promise<TaskReply> {
  const check = await requireSwitchForAction("view");
  if (check.status === "forbidden") return { status: "forbidden", message: TASK_WORDS.notYours };
  const parsed = stepInput.safeParse(input);
  if (!parsed.success) return { status: "refused", message: RELOAD };
  return startTask(check.member.activeStoreId, actorOf(check), parsed.data.id);
}

/** Two people completing at once: the second finds it already complete, which reads as success (the list refreshes). */
export async function completeTaskAction(input: unknown): Promise<TaskReply> {
  const check = await requireSwitchForAction("view");
  if (check.status === "forbidden") return { status: "forbidden", message: TASK_WORDS.notYours };
  const parsed = completeInput.safeParse(input);
  if (!parsed.success) return { status: "refused", message: RELOAD };
  const out = await completeTask(check.member.activeStoreId, actorOf(check), parsed.data.id, parsed.data.expectedPublished);
  return out.status === "already" ? { status: "saved" } : out;
}
