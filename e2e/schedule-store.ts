// Helpers for schedule.spec.ts (0.8.2): a store of its own with a VM Manager (the sign-up's own account), a second VM
// Manager for the two-context conflict, a VM Worker, Table 1 published, and one open task due a few days out that no
// block covers yet. Reads and writes go straight to the development database as the owner (as tasks-store.ts does).
// account-store.ts's clearAccounts removes the people and the store; the store's schedule goes with it (cascade).

import { randomUUID } from "node:crypto";

import { storeToday } from "../lib/time/format";

import { sql } from "./map-store";
import { seedLiveStore } from "./live-planogram-store";

export const TASK = "Dress the front window";

/** Table 1 published, plus a task due three days out (inside "Not scheduled yet" and the Hub's VM time card). */
export async function seedScheduleStore(store: string): Promise<void> {
  await seedLiveStore(store);
  const due = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  await sql()`insert into tasks (id, store_id, title, created_by_name, due_date) values (${randomUUID()}, ${store}, ${TASK}, 'Seed', ${due})`;
}

/** A person's name as the database has it (what the person sheet lists). */
export async function nameOf(email: string): Promise<string> {
  const [row] = await sql()`select name from "user" where email = ${email}`;
  return String(row.name);
}

export type DayCounts = { days: number; slots: number; people: number; blocks: number; links: number; version: number | null; priorities: string | null };

/** What the store's schedule holds now; `day` narrows it to one date. */
export async function dayCounts(store: string, day?: string): Promise<DayCounts> {
  const db = sql();
  const [row] = await db`
    select count(*)::int as days, max(version)::int as version, max(priorities) as priorities,
      coalesce(sum((select count(*) from schedule_slots where schedule_id = s.id)), 0)::int as slots,
      coalesce(sum((select count(*) from schedule_people where schedule_id = s.id)), 0)::int as people,
      coalesce(sum((select count(*) from schedule_blocks where schedule_id = s.id)), 0)::int as blocks
    from schedules s where s.store_id = ${store} and (${day ?? null}::date is null or s.day = ${day ?? null}::date)`;
  const [links] = await db`select count(*)::int as n from schedule_block_tasks where store_id = ${store}`;
  return { days: row.days, slots: row.slots, people: row.people, blocks: row.blocks, links: links.n, version: row.version, priorities: row.priorities ?? null };
}

/** The dates of the store's schedule days, oldest first ("2026-12-03"). */
export async function dayDates(store: string): Promise<string[]> {
  const rows = await sql()`select day::text as d from schedules where store_id = ${store} order by day`;
  return rows.map((r) => String(r.d));
}

/** The date after `iso`. */
export const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The far-off date the roles spec reads (the role store keeps no schedule near today; the Hub specs count its cards). */
export const READABLE_DAY = "2031-03-03";

/**
 * A day with one time, one person and one whole-team block, written in ONE statement so two workers seeding at once
 * can't leave it half made (the unique day makes the second a no-op). Left in place: nothing near today reads it.
 */
export async function seedReadableDay(store: string): Promise<void> {
  await sql()`
    with d as (insert into schedules (store_id, day, created_by_name) values (${store}, ${READABLE_DAY}, 'Seed') on conflict do nothing returning id),
    t as (insert into schedule_slots (store_id, schedule_id, starts_at, ends_at) select ${store}, id, 420, 450 from d returning id, schedule_id),
    p as (insert into schedule_people (store_id, schedule_id, name, position) select ${store}, id, 'E2E Reader Person', 0 from d)
    insert into schedule_blocks (store_id, schedule_id, start_slot_id, span, label, whole_team) select ${store}, schedule_id, id, 1, 'E2E Connect', true from t`;
}

/** Time zones tried in turn: the first where the local time is mid-day right now (between 3:00 and 20:00). */
const MID_DAY_ZONES = ["America/Los_Angeles", "America/New_York", "Europe/London", "Asia/Tokyo", "Australia/Sydney"];
const minutesIn = (zone: string, at: Date) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (n("hour") % 24) * 60 + n("minute");
};

export type MyDaySeed = {
  zone: string;
  today: string;
  tomorrow: string;
  /** The worker's "during" block's start (store minutes): a 5-minute floor of now, minus 30. It covers now. */
  start: number;
  /** Task titles: the worker's own (in the current block), the manager's (same block), the worker's unlinked one. */
  own: string;
  others: string;
  unlinked: string;
};
export const MY_DAY_TASKS = { own: "Fold the tee wall", others: "Steam the dresses", unlinked: "Wipe the mirrors" };

/**
 * One store's day for My Day (0.8.3). The store goes to a time zone where it is mid-day now, so no block runs past
 * midnight. Today: the worker and the manager in a block covering now (start-30 .. start+60 from the floor of now), the
 * worker alone in a later block, a third person (`other`) only in a block that starts after now (Floor default at the
 * Hub). Tomorrow: the Sales Associate, 9:00 to 9:30. Tasks: the worker's and the manager's linked to the current block,
 * one more of the worker's linked to none.
 */
export async function seedMyDayStore(store: string, who: { worker: string; manager: string; other: string; associate: string }): Promise<MyDaySeed> {
  const db = sql();
  const at = new Date();
  const zone = MID_DAY_ZONES.find((z) => minutesIn(z, at) >= 180 && minutesIn(z, at) <= 1200) ?? "America/Los_Angeles";
  await db`insert into store_settings (store_id, timezone) values (${store}, ${zone}) on conflict (store_id) do update set timezone = excluded.timezone, version = store_settings.version + 1`;
  const today = storeToday(zone, at);
  const tomorrow = nextDay(today);
  const start = minutesIn(zone, at) - (minutesIn(zone, at) % 5) - 30;
  const ids = async (email: string) => {
    const [row] = await db`select id, name from "user" where email = ${email}`;
    return { id: String(row.id), name: String(row.name) };
  };
  const [worker, manager, other, associate] = [await ids(who.worker), await ids(who.manager), await ids(who.other), await ids(who.associate)];

  const dayRow = async (day: string) => String((await db`insert into schedules (id, store_id, day, created_by_name) values (${randomUUID()}, ${store}, ${day}, 'Seed') returning id`)[0].id);
  const slot = async (schedule: string, startsAt: number, endsAt: number) => {
    const id = randomUUID();
    await db`insert into schedule_slots (id, store_id, schedule_id, starts_at, ends_at) values (${id}, ${store}, ${schedule}, ${startsAt}, ${endsAt})`;
    return id;
  };
  const person = async (schedule: string, p: { id: string; name: string }, position: number) => {
    const id = randomUUID();
    await db`insert into schedule_people (id, store_id, schedule_id, name, user_id, position) values (${id}, ${store}, ${schedule}, ${p.name}, ${p.id}, ${position})`;
    return id;
  };
  const block = async (schedule: string, slotId: string, label: string, people: string[]) => {
    const id = randomUUID();
    await db`insert into schedule_blocks (id, store_id, schedule_id, start_slot_id, span, label) values (${id}, ${store}, ${schedule}, ${slotId}, 1, ${label})`;
    for (const personId of people) await db`insert into schedule_block_people (store_id, block_id, person_id) values (${store}, ${id}, ${personId})`;
    return id;
  };
  const task = async (title: string, assignee: { id: string; name: string }, blockId: string | null) => {
    const id = randomUUID();
    await db`insert into tasks (id, store_id, title, created_by_name, assigned_to, assigned_to_name) values (${id}, ${store}, ${title}, 'Seed', ${assignee.id}, ${assignee.name})`;
    if (blockId) await db`insert into schedule_block_tasks (store_id, block_id, task_id) values (${store}, ${blockId}, ${id})`;
  };

  const sch = await dayRow(today);
  const [wp, mp, op] = [await person(sch, worker, 0), await person(sch, manager, 1), await person(sch, other, 2)];
  const now = await block(sch, await slot(sch, start, start + 90), "Refold denim", [wp, mp]);
  await block(sch, await slot(sch, start + 120, start + 150), "Window refresh", [wp]);
  await block(sch, await slot(sch, start + 150, start + 180), "Stockroom bins", [op]);
  await task(MY_DAY_TASKS.own, worker, now);
  await task(MY_DAY_TASKS.others, manager, now);
  await task(MY_DAY_TASKS.unlinked, worker, null);

  const next = await dayRow(tomorrow);
  await block(next, await slot(next, 540, 570), "Opening set", [await person(next, associate, 0)]);
  return { zone, today, tomorrow, start, ...MY_DAY_TASKS };
}

/** Adds an account that already exists to the store as a Sales Associate (joinAs covers only the VM roles). */
export async function joinAsAssociate(email: string, storeName: string): Promise<void> {
  await sql()`insert into member (id, organization_id, user_id, role, created_at, role_id)
    select ${randomUUID()}, o.id, u.id, 'member', now(), (select id from role_definitions where store_id = o.id and builtin = 'sales_associate')
    from organization o, "user" u where o.name = ${storeName} and u.email = ${email}`;
}
