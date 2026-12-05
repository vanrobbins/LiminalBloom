// Setup for My Day's DB tests, written as the owner (setting up is not what they check).

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, scheduleBlockTasks, zones } from "@/db/schema";
import type { TaskActor } from "@/lib/tasks/types";
import { scheduleBlockPeople, scheduleBlocks, schedulePeople, scheduleSlots, schedules } from "@liminal-bloom/scheduler/schema";

export type TestDay = { scheduleId: string; slots: Map<number, string>; people: Map<string, string> };

/** A day with 30-minute times at `starts` and these people (a null `arrivesAt` means there from the start). */
export async function addDay(store: string, day: string, starts: number[], people: { actor?: TaskActor; name: string; arrivesAt?: number }[]): Promise<TestDay> {
  const [{ id: scheduleId }] = await db.insert(schedules).values({ storeId: store, day, createdByName: "Vic Lead" }).returning({ id: schedules.id });
  const slots = new Map(starts.map((s) => [s, randomUUID()]));
  await db.insert(scheduleSlots).values([...slots].map(([startsAt, id]) => ({ id, storeId: store, scheduleId, startsAt, endsAt: startsAt + 30 })));
  const ids = new Map(people.map((p) => [p.name, randomUUID()]));
  await db.insert(schedulePeople).values(people.map((p, position) => ({ id: ids.get(p.name)!, storeId: store, scheduleId, name: p.name, userId: p.actor?.id ?? null, arrivesAt: p.arrivesAt ?? null, position })));
  return { scheduleId, slots, people: ids };
}

/** A block from time `start`; `who` null is the whole team. Linked tasks are the block's. */
export async function addBlock(store: string, d: TestDay, start: number, span: number, label: string, who: string[] | null, taskIds: string[] = []): Promise<string> {
  const id = randomUUID();
  await db.insert(scheduleBlocks).values({ id, storeId: store, scheduleId: d.scheduleId, startSlotId: d.slots.get(start)!, span, label, wholeTeam: who === null });
  if (who?.length) await db.insert(scheduleBlockPeople).values(who.map((name) => ({ storeId: store, blockId: id, personId: d.people.get(name)! })));
  if (taskIds.length) await db.insert(scheduleBlockTasks).values(taskIds.map((taskId) => ({ storeId: store, blockId: id, taskId })));
  return id;
}

/** Puts the fixture in a new zone and returns its id. */
export async function zoneFor(store: string, fixtureId: string, name: string): Promise<string> {
  const id = randomUUID();
  await db.insert(zones).values({ id, storeId: store, name, type: "display", color: "zone-1", points: [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }] });
  await db.update(fixtures).set({ zoneId: id }).where(eq(fixtures.id, fixtureId));
  return id;
}
