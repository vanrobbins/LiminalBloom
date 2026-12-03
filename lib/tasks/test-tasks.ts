// Setup for the Tasks DB tests, written as the owner (like lib/planograms/test-adjustments.ts): setting up is not what they check.

import { eq } from "drizzle-orm";

import { user } from "@/db/auth-schema";
import { db } from "@/db";
import { planogramAdjustments, planograms, tasks } from "@/db/schema";
import { makePerson } from "@/lib/access/test-roles";
import { addAdjustment, storeWithPlanogram, type AdjustSetup } from "@/lib/planograms/test-adjustments";

import type { TaskActor } from "./types";

export type TaskSetup = AdjustSetup & { manager: TaskActor; worker: TaskActor; other: TaskActor };

/** A person in the store with a real name, as an actor. */
export async function actorIn(store: string, name: string, manages: boolean): Promise<TaskActor> {
  const { userId } = await makePerson(store, null);
  await db.update(user).set({ name }).where(eq(user.id, userId));
  return { id: userId, name, manages };
}

/** A store with a planogram (never published) and a manager, a worker and another worker. */
export async function taskStore(label: string): Promise<TaskSetup> {
  const s = await storeWithPlanogram(label);
  return { ...s, manager: await actorIn(s.store, "Mia Manager", true), worker: await actorIn(s.store, "Wes Worker", false), other: await actorIn(s.store, "Oli Other", false) };
}

export const publish = (s: AdjustSetup, number = 1) => db.update(planograms).set({ publishedVersion: number, hasDraft: false }).where(eq(planograms.id, s.planogramId));

/** A published Quick Adjust (or one in `state`) on the store's planogram. */
export async function adjustmentIn(s: AdjustSetup, state: "draft" | "published" | "ended"): Promise<string> {
  if (state === "draft") return addAdjustment(s);
  if (state === "published") return addAdjustment(s, { state: "published", publishedAt: new Date(), publishedByName: "Mia" });
  return addAdjustment(s, { state: "ended", endedReason: "reverted", endedAt: new Date() });
}

export const addTask = async (s: AdjustSetup, over: Partial<typeof tasks.$inferInsert> = {}) =>
  (await db.insert(tasks).values({ storeId: s.store, title: "Reset the front table", createdByName: "Mia Manager", ...over }).returning({ id: tasks.id }))[0].id;

export const taskRow = async (id: string) => (await db.select().from(tasks).where(eq(tasks.id, id)))[0];
export const planogramRow = async (s: AdjustSetup) => (await db.select().from(planograms).where(eq(planograms.id, s.planogramId)))[0];
export const adjustmentRow = async (id: string) => (await db.select().from(planogramAdjustments).where(eq(planogramAdjustments.id, id)))[0];

export const assigned = (a: TaskActor) => ({ assignedTo: a.id, assignedToName: a.name });
