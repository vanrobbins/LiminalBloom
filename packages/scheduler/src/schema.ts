// ---------------------------------------------------------------------------
// VM schedule tables (docs/superpowers/specs/2026-12-03-0.8.2-vm-schedule-design.md §4.1): one `schedules` row per store
// day, its times (slots), people and blocks. Times are wall-clock minutes after the store's midnight. The day's `version`
// guards every save, so no table below it carries one. Grants, RLS, the category foreign key's column list and the
// deferrable slot-start unique are added by hand in 0038, as in 0037. `schedule_block_tasks` (links to tasks) is an app
// table in db/schema/schedule-tasks.ts.
// ---------------------------------------------------------------------------

import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, pgTable, primaryKey, smallint, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { user } from "@liminal-bloom/db/auth-schema";

import { mapCreatedAt, mapStoreId, mapUpdatedAt, mapVersion } from "./columns";

export const schedules = pgTable(
  "schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreId(),
    // The store's calendar day.
    day: date("day").notNull(),
    priorities: text("priorities"),
    createdByName: text("created_by_name").notNull(),
    version: mapVersion(),
    createdAt: mapCreatedAt(),
    updatedAt: mapUpdatedAt(),
  },
  (t) => [
    unique("schedules_store_day").on(t.storeId, t.day),
    uniqueIndex("schedules_store_id_unique").on(t.storeId, t.id),
    check("schedules_priorities", sql`${t.priorities} is null or char_length(${t.priorities}) <= 200`),
  ],
);

export const scheduleCategories = pgTable(
  "schedule_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreId(),
    name: text("name").notNull(),
    hue: smallint("hue").notNull(),
    position: smallint("position").notNull(),
    version: mapVersion(),
    createdAt: mapCreatedAt(),
    updatedAt: mapUpdatedAt(),
  },
  (t) => [
    uniqueIndex("schedule_categories_store_id_unique").on(t.storeId, t.id),
    uniqueIndex("schedule_categories_store_name_unique").on(t.storeId, sql`lower(${t.name})`),
    check("schedule_categories_name", sql`char_length(btrim(${t.name})) between 1 and 30`),
    check("schedule_categories_hue", sql`${t.hue} between 0 and 359`),
    check("schedule_categories_position", sql`${t.position} >= 0`),
  ],
);

export const scheduleSlots = pgTable(
  "schedule_slots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreId(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
    startsAt: smallint("starts_at").notNull(),
    endsAt: smallint("ends_at").notNull(),
  },
  (t) => [
    foreignKey({ name: "schedule_slots_day_fk", columns: [t.storeId, t.scheduleId], foreignColumns: [schedules.storeId, schedules.id] }).onDelete("cascade"),
    uniqueIndex("schedule_slots_store_id_unique").on(t.storeId, t.id),
    // DEFERRABLE INITIALLY DEFERRED by hand in 0038: a save may retime a chain of times in one statement.
    unique("schedule_slots_day_start").on(t.scheduleId, t.startsAt),
    check("schedule_slots_starts_at", sql`${t.startsAt} between 0 and 1435`),
    check("schedule_slots_ends_at", sql`${t.endsAt} between 5 and 1440`),
    check("schedule_slots_order", sql`${t.endsAt} > ${t.startsAt}`),
    check("schedule_slots_step", sql`${t.startsAt} % 5 = 0 and ${t.endsAt} % 5 = 0`),
  ],
);

export const schedulePeople = pgTable(
  "schedule_people",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreId(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    roleLabel: text("role_label"),
    // Null for a name only. The name is copied in; set null when the account goes.
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    arrivesAt: smallint("arrives_at"),
    position: smallint("position").notNull(),
  },
  (t) => [
    foreignKey({ name: "schedule_people_day_fk", columns: [t.storeId, t.scheduleId], foreignColumns: [schedules.storeId, schedules.id] }).onDelete("cascade"),
    uniqueIndex("schedule_people_store_id_unique").on(t.storeId, t.id),
    uniqueIndex("schedule_people_day_user_unique").on(t.scheduleId, t.userId).where(sql`${t.userId} is not null`),
    check("schedule_people_name", sql`char_length(btrim(${t.name})) between 1 and 40`),
    check("schedule_people_role_label", sql`${t.roleLabel} is null or char_length(${t.roleLabel}) <= 30`),
    check("schedule_people_arrives_at", sql`${t.arrivesAt} is null or (${t.arrivesAt} between 0 and 1435 and ${t.arrivesAt} % 5 = 0)`),
    check("schedule_people_position", sql`${t.position} >= 0`),
  ],
);

export const scheduleBlocks = pgTable(
  "schedule_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreId(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
    startSlotId: uuid("start_slot_id").notNull(),
    span: smallint("span").notNull(),
    label: text("label").notNull(),
    note: text("note"),
    // Set null when the colour is deleted (by hand in 0038: the column list keeps store_id).
    categoryId: uuid("category_id"),
    // A whole-team block has no schedule_block_people rows.
    wholeTeam: boolean("whole_team").notNull().default(false),
  },
  (t) => [
    foreignKey({ name: "schedule_blocks_day_fk", columns: [t.storeId, t.scheduleId], foreignColumns: [schedules.storeId, schedules.id] }).onDelete("cascade"),
    // No cascade: a save moves blocks before it deletes a time.
    foreignKey({ name: "schedule_blocks_start_fk", columns: [t.storeId, t.startSlotId], foreignColumns: [scheduleSlots.storeId, scheduleSlots.id] }),
    foreignKey({ name: "schedule_blocks_category_fk", columns: [t.storeId, t.categoryId], foreignColumns: [scheduleCategories.storeId, scheduleCategories.id] }).onDelete("set null"),
    uniqueIndex("schedule_blocks_store_id_unique").on(t.storeId, t.id),
    index("schedule_blocks_schedule_idx").on(t.scheduleId),
    check("schedule_blocks_span", sql`${t.span} between 1 and 48`),
    check("schedule_blocks_label", sql`char_length(btrim(${t.label})) between 1 and 60`),
    check("schedule_blocks_note", sql`${t.note} is null or char_length(${t.note}) <= 300`),
  ],
);

export const scheduleBlockPeople = pgTable(
  "schedule_block_people",
  {
    storeId: mapStoreId(),
    blockId: uuid("block_id").notNull(),
    personId: uuid("person_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.blockId, t.personId] }),
    foreignKey({ name: "schedule_block_people_block_fk", columns: [t.storeId, t.blockId], foreignColumns: [scheduleBlocks.storeId, scheduleBlocks.id] }).onDelete("cascade"),
    foreignKey({ name: "schedule_block_people_person_fk", columns: [t.storeId, t.personId], foreignColumns: [schedulePeople.storeId, schedulePeople.id] }).onDelete("cascade"),
    index("schedule_block_people_person_idx").on(t.storeId, t.personId),
  ],
);
