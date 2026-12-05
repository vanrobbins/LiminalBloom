// The statements of one save, in an order that never trips a foreign key or a cascade (spec §5.3, plan notes):
// the guarded version bump, then slot inserts and updates, the deletes of people (before the inserts: a member can be
// removed and added back in one save, and the partial unique on (day, member) is not deferrable; their block-person rows
// cascade), people, blocks, block people, links, and last the deletes of blocks and slots (a block is moved off a time
// before the time goes). Inserts are plain: a reused primary key
// is a lost race (`isDuplicateId`), never an overwrite of another day's row. Updates are pinned to this day.

import "server-only";

import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import type { DayChanges } from "./diff";
import type { Day } from "./model";
import { scheduleBlockPeople, scheduleBlocks, schedulePeople, scheduleSlots, schedules } from "./schema";
import { scopeOf } from "./scope";
import type { ScopedDeps } from "./server-types";

/** `with changed as (<query>) select layout_assert(<exactly one row>, label)`: raises `layout_conflict:<label>`, rolling the batch back. */
export function guarded(deps: ScopedDeps, query: { getSQL(): SQL }, label: string): BatchItem<"pg"> {
  // The builder goes in bare: drizzle wraps it in parentheses itself.
  return deps.db.execute(sql`with changed as ${query} select layout_assert((select count(*) from changed) = 1, ${label})`);
}

type Column = [name: string, type: string];

/** One `update … from (values …)` for many rows of a day's table, matched by id and pinned to the store and day. */
function bulkUpdate(deps: ScopedDeps, dayId: string, table: string, columns: Column[], rows: unknown[][]): BatchItem<"pg"> {
  const names = sql.raw(["id", ...columns.map(([c]) => c)].join(", "));
  const types = ["uuid", ...columns.map(([, t]) => t)];
  const values = sql.join(
    rows.map((r) => sql`(${sql.join(r.map((v, i) => sql`${v}::${sql.raw(types[i])}`), sql`, `)})`),
    sql`, `,
  );
  // A plan's child rows carry no store: the day (inside the plan's own transaction) is the pin.
  const store = scopeOf(deps).storeSql();
  const scoped = store === null ? sql`` : sql` and t.store_id = ${store}`;
  const set = sql.join(columns.map(([c]) => sql`${sql.raw(c)} = v.${sql.raw(c)}`), sql`, `);
  return deps.db.execute(
    sql`update ${sql.raw(table)} as t set ${set} from (values ${values}) as v(${names}) where t.id = v.id${scoped} and t.schedule_id = ${dayId}`,
  );
}

const ids = <T extends { id: string }>(rows: T[]) => new Set(rows.map((r) => r.id));

/**
 * `current` is the stored day, `next` what it becomes, `change` what the browser sent. `next` carries the people's
 * final names and member links (apply.ts), so rows are written from it, not from the request.
 */
export function saveStatements(deps: ScopedDeps, current: Day, next: Day, change: DayChanges): BatchItem<"pg">[] {
  const scope = scopeOf(deps);
  const storeId = scope.child();
  const dayId = current.id;
  const out: BatchItem<"pg">[] = [];

  out.push(
    guarded(
      deps,
      deps.db
        .update(schedules)
        .set({ version: sql`${schedules.version} + 1`, priorities: change.priorities, updatedAt: new Date() })
        .where(and(eq(schedules.id, dayId), scope.day(), eq(schedules.version, current.version)))
        .returning({ id: schedules.id }),
      `schedule:${dayId}`,
    ),
  );

  const hadSlot = ids(current.slots);
  const slots = change.slots.upserts;
  const newSlots = slots.filter((s) => !hadSlot.has(s.id));
  const oldSlots = slots.filter((s) => hadSlot.has(s.id));
  if (newSlots.length) out.push(deps.db.insert(scheduleSlots).values(newSlots.map((s) => ({ id: s.id, storeId, scheduleId: dayId, startsAt: s.startsAt, endsAt: s.endsAt }))));
  if (oldSlots.length) out.push(bulkUpdate(deps, dayId, "schedule_slots", [["starts_at", "smallint"], ["ends_at", "smallint"]], oldSlots.map((s) => [s.id, s.startsAt, s.endsAt])));

  if (change.people.deletes.length) out.push(deps.db.delete(schedulePeople).where(and(scope.on(schedulePeople.storeId), eq(schedulePeople.scheduleId, dayId), inArray(schedulePeople.id, change.people.deletes))));

  const hadPerson = ids(current.people);
  const people = next.people.filter((p) => change.people.upserts.some((u) => u.id === p.id));
  const newPeople = people.filter((p) => !hadPerson.has(p.id));
  const oldPeople = people.filter((p) => hadPerson.has(p.id));
  if (newPeople.length) {
    out.push(deps.db.insert(schedulePeople).values(newPeople.map((p) => ({ id: p.id, storeId, scheduleId: dayId, name: p.name, roleLabel: p.roleLabel, userId: p.userId, arrivesAt: p.arrivesAt, position: p.position }))));
  }
  if (oldPeople.length) {
    out.push(bulkUpdate(deps, dayId, "schedule_people", [["name", "text"], ["role_label", "text"], ["arrives_at", "smallint"], ["position", "smallint"]], oldPeople.map((p) => [p.id, p.name, p.roleLabel, p.arrivesAt, p.position])));
  }

  const hadBlock = ids(current.blocks);
  const blocks = change.blocks.upserts;
  const newBlocks = blocks.filter((b) => !hadBlock.has(b.id));
  const oldBlocks = blocks.filter((b) => hadBlock.has(b.id));
  if (newBlocks.length) {
    out.push(deps.db.insert(scheduleBlocks).values(newBlocks.map((b) => ({ id: b.id, storeId, scheduleId: dayId, startSlotId: b.startSlotId, span: b.span, label: b.label.trim(), note: b.note, categoryId: b.categoryId, wholeTeam: b.wholeTeam }))));
  }
  if (oldBlocks.length) {
    out.push(
      bulkUpdate(deps, dayId, "schedule_blocks", [["start_slot_id", "uuid"], ["span", "smallint"], ["label", "text"], ["note", "text"], ["category_id", "uuid"], ["whole_team", "boolean"]],
        oldBlocks.map((b) => [b.id, b.startSlotId, b.span, b.label.trim(), b.note, b.categoryId, b.wholeTeam])),
    );
  }

  // Block people: the changed blocks' rows are replaced whole.
  if (oldBlocks.length) {
    out.push(deps.db.delete(scheduleBlockPeople).where(and(scope.on(scheduleBlockPeople.storeId), inArray(scheduleBlockPeople.blockId, oldBlocks.map((b) => b.id)))));
  }
  const pairs = blocks.flatMap((b) => b.personIds.map((personId) => ({ storeId, blockId: b.id, personId })));
  if (pairs.length) out.push(deps.db.insert(scheduleBlockPeople).values(pairs));

  if (deps.links && (change.links.adds.length || change.links.removes.length)) out.push(...deps.links.statements(change.links.adds, change.links.removes));

  const { blocks: gone, slots: times } = change;
  if (gone.deletes.length) out.push(deps.db.delete(scheduleBlocks).where(and(scope.on(scheduleBlocks.storeId), eq(scheduleBlocks.scheduleId, dayId), inArray(scheduleBlocks.id, gone.deletes))));
  if (times.deletes.length) out.push(deps.db.delete(scheduleSlots).where(and(scope.on(scheduleSlots.storeId), eq(scheduleSlots.scheduleId, dayId), inArray(scheduleSlots.id, times.deletes))));
  return out;
}
