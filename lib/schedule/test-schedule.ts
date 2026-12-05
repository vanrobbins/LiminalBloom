// Setup for the schedule's app DB tests, written as the owner: setting up is not what they check.

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { scheduleBlockTasks, tasks } from "@/db/schema";
import { makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { scheduleBlocks, scheduleSlots, schedules } from "@liminal-bloom/scheduler/schema";

import { scheduleDeps } from "./deps";

/** A store with its built-in roles and a VM Manager, who holds schedule.edit. */
export async function leadStore(label: string) {
  const { store, roles } = await makeStoreWithRoles(label);
  const lead = await makePerson(store, roles.vm_manager);
  await db.update(user).set({ name: "Vic Lead" }).where(eq(user.id, lead.userId));
  const me = { id: lead.userId, name: "Vic Lead" };
  return { store, roles, lead: me, deps: scheduleDeps(store, me) };
}

export const addTask = async (store: string, over: Partial<typeof tasks.$inferInsert> = {}) =>
  (await db.insert(tasks).values({ storeId: store, title: "Reset the front table", createdByName: "Vic Lead", ...over }).returning({ id: tasks.id }))[0].id;

/** A day with one block on it, optionally linked to a task; the block is the day's only time. */
export async function dayWithBlock(store: string, day: string, taskId?: string): Promise<{ scheduleId: string; blockId: string }> {
  const [{ id: scheduleId }] = await db.insert(schedules).values({ storeId: store, day, createdByName: "Vic Lead" }).returning({ id: schedules.id });
  const slotId = randomUUID();
  await db.insert(scheduleSlots).values({ id: slotId, storeId: store, scheduleId, startsAt: 420, endsAt: 450 });
  const blockId = randomUUID();
  await db.insert(scheduleBlocks).values({ id: blockId, storeId: store, scheduleId, startSlotId: slotId, span: 1, label: "Set", wholeTeam: true });
  if (taskId) await db.insert(scheduleBlockTasks).values({ storeId: store, blockId, taskId });
  return { scheduleId, blockId };
}
