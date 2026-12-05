// Home's two task reads (0.8.1 spec §5.4): "Your tasks" for everyone with view, "Team tasks" for tasks.manage. One read of
// the store's open tasks serves both; the team read only runs for a viewer who may see it (readsFor decides, so a viewer
// without the switch is never sent, and the loader never reads, what they may not see).

import "server-only";

import { and, eq, ne } from "drizzle-orm";

import { tasks } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { compareNames } from "@/lib/natural-sort";

import { storeMembers } from "./members";
import { taskQuery, toTaskRow } from "./rows";
import { sortTasks, taskStatus } from "./status";
import type { TaskRow } from "./types";

export const HUB_TASKS_SHOWN = 5;

export type YourTasks = { rows: TaskRow[]; total: number; today: string };
export type TeamTasks = { rows: TaskRow[]; total: number; overdue: number; unassigned: number; today: string };

const unassigned = (t: TaskRow) => t.assigneeId === null || t.leftStore;

/** Overdue (oldest first), then unassigned, then the rest by due date (undated last), each then by title. */
function teamOrder(rows: readonly TaskRow[], today: string): TaskRow[] {
  const group = (t: TaskRow) => (taskStatus(t, today) === "overdue" ? 0 : unassigned(t) ? 1 : 2);
  return [...rows].sort((a, b) => {
    if (group(a) !== group(b)) return group(a) - group(b);
    if (a.dueDate !== b.dueDate) return a.dueDate === null ? 1 : b.dueDate === null ? -1 : a.dueDate < b.dueDate ? -1 : 1;
    return compareNames(a.title, b.title);
  });
}

export async function homeTasks(storeId: string, userId: string, today: string, wants: { yours: boolean; team: boolean }): Promise<{ yours: YourTasks | null; team: TeamTasks | null }> {
  if (!wants.yours && !wants.team) return { yours: null, team: null };
  const open = and(eq(tasks.storeId, storeId), ne(tasks.state, "complete"));
  // The team card needs everyone's open tasks; the viewer's own are among them. Without it, only the viewer's.
  const [[rows], members] = await Promise.all([withStore(storeId, [taskQuery(wants.team ? open : and(open, eq(tasks.assignedTo, userId)))]), wants.team ? storeMembers(storeId) : Promise.resolve([])]);
  const memberIds = new Set(members.map((m) => m.userId));
  // Without the member read nothing is marked as left: the viewer's own tasks never are.
  const all = rows.map((r) => toTaskRow(r, wants.team ? memberIds : new Set([userId])));
  const mine = sortTasks(all.filter((t) => t.assigneeId === userId), today);
  const others = all.filter((t) => t.assigneeId !== userId);
  return {
    yours: wants.yours ? { rows: mine.slice(0, HUB_TASKS_SHOWN), total: mine.length, today } : null,
    team: wants.team
      ? { rows: teamOrder(others, today).slice(0, HUB_TASKS_SHOWN), total: others.length, overdue: others.filter((t) => taskStatus(t, today) === "overdue").length, unassigned: others.filter(unassigned).length, today }
      : null,
  };
}
