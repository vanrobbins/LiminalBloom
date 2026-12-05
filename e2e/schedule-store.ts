// Helpers for schedule.spec.ts (0.8.2): a store of its own with a VM Manager (the sign-up's own account), a second VM
// Manager for the two-context conflict, a VM Worker, Table 1 published, and one open task due a few days out that no
// block covers yet. Reads and writes go straight to the development database as the owner (as tasks-store.ts does).
// account-store.ts's clearAccounts removes the people and the store; the store's schedule goes with it (cascade).

import { randomUUID } from "node:crypto";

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
