// The demo store's six tasks (0.8.1 spec §8): one overdue, one in progress, one complete with a floor mark, one unassigned,
// one on a Quick Adjust, one plain, one for the VM worker that no block holds. Written after the map is replaced (the fixtures it links are new on every reseed), as
// the owner, like the rest of the seed. Safe to re-run: the store's tasks are replaced each time.
// Like build.ts, import this only after target.ts has chosen the database.

import { and, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/db";
import { member, user } from "@/db/auth-schema";
import { fixtureFaces, fixtures, planogramAdjustments, planograms, planogramVersions, tasks } from "@/db/schema";
import type { BuiltinRoleKey } from "@/lib/access/roles";
import { storeTimezone } from "@/lib/store-settings";
import { storeToday } from "@/lib/time/format";

import { DEMO_PEOPLE } from "./people";

export type Who = { id: string; name: string };

const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The demo accounts that are in the store, by role; a role with no account there is left out. */
export async function demoMembers(storeId: string): Promise<Map<BuiltinRoleKey, Who>> {
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, storeId), inArray(user.email, DEMO_PEOPLE.map((p) => p.email))));
  const out = new Map<BuiltinRoleKey, Who>();
  for (const person of DEMO_PEOPLE) {
    const found = rows.find((r) => r.email === person.email);
    if (found) out.set(person.key, { id: found.id, name: found.name });
  }
  return out;
}

/** A planogram published at Version 1 for the fixture, made if it has none. */
async function publishedPlanogram(storeId: string, fixtureId: string, by: string): Promise<string> {
  const [existing] = await db.select({ id: planograms.id, published: planograms.publishedVersion }).from(planograms).where(and(eq(planograms.storeId, storeId), eq(planograms.fixtureId, fixtureId)));
  const id = existing?.id ?? crypto.randomUUID();
  if (!existing) await db.insert(planograms).values({ id, storeId, fixtureId, publishedVersion: 1, hasDraft: false });
  if (existing && existing.published === null) await db.update(planograms).set({ publishedVersion: 1, hasDraft: false }).where(eq(planograms.id, id));
  if (!existing || existing.published === null) await db.insert(planogramVersions).values({ storeId, planogramId: id, number: 1, publishedByName: by, placements: [] });
  await db.update(planograms).set({ floorSetVersion: null, floorSetAt: null, floorSetByName: null }).where(eq(planograms.id, id));
  return id;
}

/** Replaces the store's tasks with the seven. Returns how many. */
export async function seedDemoTasks(storeId: string, ownerEmail: string, now: Date = new Date()): Promise<number> {
  const today = storeToday(await storeTimezone(storeId), now);
  const people = await demoMembers(storeId);
  const [owner] = await db.select({ id: user.id, name: user.name }).from(user).where(eq(user.email, ownerEmail));
  const manager = people.get("store_manager") ?? (owner ? { id: owner.id, name: owner.name } : null);
  const creator = manager?.name ?? "Demo";
  const worker = people.get("vm_worker") ?? manager;
  const associate = people.get("sales_associate") ?? manager;
  const assistant = people.get("assistant_manager") ?? manager;
  const assign = (who: Who | null | undefined) => (who ? { assignedTo: who.id, assignedToName: who.name } : {});

  // Two fixtures that show product (faces, not a lower table or a run's later rack) carry the linked tasks.
  const candidates = await db.select({ id: fixtures.id, name: fixtures.name }).from(fixtures).where(and(eq(fixtures.storeId, storeId), isNull(fixtures.tableSetId), isNull(fixtures.runId)));
  const withFaces = new Set((await db.select({ id: fixtureFaces.fixtureId }).from(fixtureFaces).where(eq(fixtureFaces.storeId, storeId))).map((f) => f.id));
  const shown = candidates.flatMap((f) => (f.name !== null && withFaces.has(f.id) ? [{ id: f.id, name: f.name }] : []));
  const [first, second] = shown.sort((a, b) => a.name.localeCompare(b.name));

  await db.delete(tasks).where(eq(tasks.storeId, storeId));
  const planA = first ? await publishedPlanogram(storeId, first.id, creator) : null;
  const planB = second ? await publishedPlanogram(storeId, second.id, creator) : null;
  let adjustmentId: string | null = null;
  if (planA) {
    // One published Quick Adjust on the first planogram (its changes are not what the demo is about).
    await db.delete(planogramAdjustments).where(eq(planogramAdjustments.planogramId, planA));
    [{ id: adjustmentId }] = await db
      .insert(planogramAdjustments)
      .values({ storeId, planogramId: planA, basedOnVersion: 1, state: "published", createdByName: creator, publishedAt: now, publishedByName: creator })
      .returning({ id: planogramAdjustments.id });
  }
  if (planB) await db.update(planograms).set({ floorSetVersion: 1, floorSetAt: now, floorSetByName: worker?.name ?? creator }).where(eq(planograms.id, planB));

  const base = { storeId, createdBy: manager?.id ?? null, createdByName: creator };
  const rows: (typeof tasks.$inferInsert)[] = [
    { ...base, title: first ? `Set ${first.name} to Version 1` : "Reset the front table", planogramId: planA, ...assign(worker), dueDate: plusDays(today, -2) },
    { ...base, title: "Refold the denim wall", note: "Start with the largest sizes.", ...assign(assistant), dueDate: plusDays(today, 2), state: "in_progress", startedAt: new Date(now.getTime() - 86_400_000) },
    {
      ...base,
      title: second ? `Set ${second.name} to Version 1` : "Dress the window",
      planogramId: planB,
      ...assign(worker),
      dueDate: plusDays(today, -1),
      state: "complete",
      startedAt: new Date(now.getTime() - 2 * 86_400_000),
      completedAt: now,
      completedBy: worker?.id ?? null,
      completedByName: worker?.name ?? creator,
      setVersion: planB ? 1 : null,
    },
    { ...base, title: "Count the stockroom bins", dueDate: plusDays(today, 5) },
    { ...base, title: first ? `Set the Quick Adjust on ${first.name}` : "Swap the sold-out tee", planogramId: planA, adjustmentId, ...assign(associate), dueDate: plusDays(today, 1) },
    { ...base, title: "Wipe down the fitting rooms", ...assign(assistant) },
    // The VM worker's, linked to no block: My Day's "Not on the schedule" shows it (0.8.3).
    { ...base, title: "Restock the fitting room hangers", ...assign(worker), dueDate: plusDays(today, 3) },
  ];
  await db.insert(tasks).values(rows);
  return rows.length;
}
