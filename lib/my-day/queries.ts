// What /my-day and the Hub read (0.8.3 spec §4.1, §4.5). Only the session's store and user: nothing here takes a person from a
// request. One withStore batch per read (row-level security on); the store's members come from a parallel owner read.

import "server-only";

import { and, asc, count, eq, gt, inArray, lte, ne } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, planograms, scheduleBlockTasks, tasks, zones } from "@/db/schema";
import type { Member } from "@/lib/current-member";
import { scheduleDeps } from "@/lib/schedule/deps";
import { storeTimezone } from "@/lib/store-settings";
import { storeMembers } from "@/lib/tasks/members";
import { taskQuery, toTaskRow } from "@/lib/tasks/rows";
import { compareTasks, sortTasks } from "@/lib/tasks/status";
import { storeToday } from "@/lib/time/format";
import { personDay, vmWindowNow, type VmWindow } from "@liminal-bloom/scheduler/person-day";
import { scheduleBlocks, scheduleCategories, schedulePeople, schedules } from "@liminal-bloom/scheduler/schema";
import { assembleDays, dayQueries, type Queries, type ScheduleDeps } from "@liminal-bloom/scheduler/server";
import type { Day } from "@liminal-bloom/scheduler/model";
import { addDays, nowMinutes } from "@liminal-bloom/scheduler/time";

import { taskLocation } from "./locations";
import { unscheduledWhere } from "./reads";
import type { MyDayBlock, MyDayView, NextVmDay } from "./types";

export const NEXT_VM_DAYS = 14;

type Viewer = { id: string; name: string };
type Rows = unknown[][];

const dayWhere = (storeId: string, day: string) => and(eq(schedules.storeId, storeId), eq(schedules.day, day));
/** The task ids held by a block on `day`. */
const linkedOn = (storeId: string, day: string) =>
  db.select({ id: scheduleBlockTasks.taskId }).from(scheduleBlockTasks).innerJoin(scheduleBlocks, eq(scheduleBlocks.id, scheduleBlockTasks.blockId)).innerJoin(schedules, eq(schedules.id, scheduleBlocks.scheduleId)).where(and(eq(scheduleBlockTasks.storeId, storeId), dayWhere(storeId, day)));

async function readDay(deps: ScheduleDeps, day: string): Promise<Day | null> {
  const q = dayQueries(deps, dayWhere(deps.storeId, day));
  return assembleDays((await deps.run(q as unknown as Queries)) as unknown as Rows)[0] ?? null;
}

async function nextVmDay(deps: ScheduleDeps, viewer: Viewer, found: string | undefined): Promise<NextVmDay | null> {
  if (!found) return null;
  const day = await readDay(deps, found);
  const me = day?.people.find((p) => p.userId === viewer.id);
  return { day: found, startsAt: day && me ? personDay(day, me.id).firstStart : null };
}

/** The viewer's own day. `now` is store minutes, null to mark no block as Now; it counts only when `day` is `today`. */
export async function loadMyDay(storeId: string, viewer: Viewer, day: string, today: string, now: number | null = null): Promise<MyDayView> {
  const deps = scheduleDeps(storeId, viewer);
  const dayQ = dayQueries(deps, dayWhere(storeId, day));
  const linked = linkedOn(storeId, day);
  const nextQ = db
    .select({ day: schedules.day })
    .from(schedules)
    .innerJoin(schedulePeople, and(eq(schedulePeople.scheduleId, schedules.id), eq(schedulePeople.userId, viewer.id)))
    .where(and(eq(schedules.storeId, storeId), gt(schedules.day, day), lte(schedules.day, addDays(day, NEXT_VM_DAYS))))
    .orderBy(asc(schedules.day))
    .limit(1);
  const zoneQ = db
    .select({ fixtureId: fixtures.id, zoneName: zones.name })
    .from(fixtures)
    .leftJoin(zones, and(eq(zones.storeId, fixtures.storeId), eq(zones.id, fixtures.zoneId)))
    .where(and(eq(fixtures.storeId, storeId), inArray(fixtures.id, db.select({ id: planograms.fixtureId }).from(planograms).innerJoin(tasks, and(eq(tasks.storeId, planograms.storeId), eq(tasks.planogramId, planograms.id))).where(and(eq(planograms.storeId, storeId), inArray(tasks.id, linked))))));
  const queries = [
    ...dayQ,
    taskQuery(and(eq(tasks.storeId, storeId), inArray(tasks.id, linked))),
    taskQuery(unscheduledWhere(storeId, viewer.id, today)),
    db.select({ id: scheduleCategories.id, name: scheduleCategories.name, hue: scheduleCategories.hue }).from(scheduleCategories).where(eq(scheduleCategories.storeId, storeId)),
    zoneQ,
    nextQ,
  ];
  const [results, members] = await Promise.all([deps.run(queries as unknown as Queries) as unknown as Promise<Rows>, storeMembers(storeId)]);
  const n = dayQ.length;
  const memberIds = new Set(members.map((m) => m.userId));
  const [linkedRows, unscheduledRows, categories, zoneRows, nextRows] = results.slice(n) as [Parameters<typeof toTaskRow>[0][], Parameters<typeof toTaskRow>[0][], { id: string; name: string; hue: number }[], { fixtureId: string; zoneName: string | null }[], { day: string }[]];
  const unscheduled = sortTasks(unscheduledRows.map((r) => toTaskRow(r, memberIds)), today);
  const found = assembleDays(results.slice(0, n))[0];
  const me = found?.people.find((p) => p.userId === viewer.id);
  const base = { day, today, priorities: found?.priorities ?? null, unscheduled };
  if (!found || !me) return { ...base, onDay: false, arrivesAt: null, coworkers: [], wholeTeam: false, blocks: [], next: await nextVmDay(deps, viewer, nextRows[0]?.day) };

  const mine = personDay(found, me.id);
  const taskById = new Map(linkedRows.map((r) => [r.id, toTaskRow(r, memberIds)]));
  const zoneOf = new Map(zoneRows.map((z) => [z.fixtureId, z.zoneName]));
  const category = new Map(categories.map((c) => [c.id, c]));
  const blocks: MyDayBlock[] = mine.blocks.map(({ block, startsAt, endsAt, others }) => ({
    id: block.id, startsAt, endsAt, label: block.label, note: block.note, wholeTeam: block.wholeTeam,
    category: block.categoryId && category.has(block.categoryId) ? { name: category.get(block.categoryId)!.name, hue: category.get(block.categoryId)!.hue } : null,
    others: others.map((p) => p.name),
    tasks: found.links
      .filter((l) => l.blockId === block.id && taskById.has(l.taskId))
      .map((l) => taskById.get(l.taskId)!)
      .sort((a, b) => compareTasks(a, b, today))
      .map((task) => ({ task, location: taskLocation(task, task.fixtureId ? (zoneOf.get(task.fixtureId) ?? null) : null) })),
    now: day === today && now !== null && now >= startsAt && now < endsAt,
  }));
  return { ...base, onDay: true, arrivesAt: me.arrivesAt, coworkers: mine.coworkers.map((p) => p.name), wholeTeam: mine.wholeTeam, blocks, next: null };
}

export type HubBlock = { id: string; startsAt: number; endsAt: number; label: string; others: string[]; wholeTeam: boolean; openTasks: number; now: boolean };
/** What the Hub needs before its first chunk: empty (window "none") for a viewer with no block on store today. */
export type MyDayHub = { today: string; window: VmWindow; blocks: HubBlock[]; unscheduled: number };

export async function myDayHub(member: Pick<Member, "activeStoreId" | "user">, now: Date = new Date()): Promise<MyDayHub> {
  const storeId = member.activeStoreId;
  const viewer = { id: member.user.id, name: member.user.name || member.user.email };
  const zone = await storeTimezone(storeId);
  const today = storeToday(zone, now);
  const minutes = nowMinutes(zone, now);
  const deps = scheduleDeps(storeId, viewer);
  const dayQ = dayQueries(deps, dayWhere(storeId, today));
  const openQ = db
    .select({ blockId: scheduleBlockTasks.blockId, n: count() })
    .from(scheduleBlockTasks)
    .innerJoin(tasks, and(eq(tasks.storeId, scheduleBlockTasks.storeId), eq(tasks.id, scheduleBlockTasks.taskId), ne(tasks.state, "complete")))
    .innerJoin(scheduleBlocks, eq(scheduleBlocks.id, scheduleBlockTasks.blockId))
    .innerJoin(schedules, eq(schedules.id, scheduleBlocks.scheduleId))
    .where(and(eq(scheduleBlockTasks.storeId, storeId), dayWhere(storeId, today)))
    .groupBy(scheduleBlockTasks.blockId);
  const unscheduledQ = db.select({ n: count() }).from(tasks).where(unscheduledWhere(storeId, viewer.id, today));
  const results = (await deps.run([...dayQ, openQ, unscheduledQ] as unknown as Queries)) as unknown as Rows;
  const n = dayQ.length;
  const day = assembleDays(results.slice(0, n))[0];
  const me = day?.people.find((p) => p.userId === viewer.id);
  const open = new Map((results[n] as { blockId: string; n: number }[]).map((r) => [r.blockId, r.n]));
  const unscheduled = (results[n + 1] as { n: number }[])[0]?.n ?? 0;
  if (!day || !me) return { today, window: "none", blocks: [], unscheduled };
  const mine = personDay(day, me.id);
  return {
    today,
    window: vmWindowNow(mine, minutes),
    unscheduled,
    blocks: mine.blocks.map(({ block, startsAt, endsAt, others }) => ({
      id: block.id, startsAt, endsAt, label: block.label, wholeTeam: block.wholeTeam, others: others.map((p) => p.name),
      openTasks: open.get(block.id) ?? 0, now: minutes >= startsAt && minutes < endsAt,
    })),
  };
}
