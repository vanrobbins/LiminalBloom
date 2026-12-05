// ---------------------------------------------------------------------------
// VM schedule tables (docs/superpowers/specs/2026-12-03-0.8.2-vm-schedule-design.md §4.1): one `schedules` row per store
// day, its times (slots), people and blocks. Times are wall-clock minutes after the store's midnight. The day's `version`
// guards every save, so no table below it carries one. Grants, RLS, the category foreign key's column list and the
// deferrable slot-start unique are added by hand in 0038, as in 0037. `schedule_block_tasks` (links to tasks) is an app
// table in db/schema/schedule-tasks.ts.
//
// 0040 (0.8.4b, docs/superpowers/specs/2026-12-03-0.8.4-standalone-email-design.md §7.1) adds personal plans: a plan owns
// days exactly as a store does. `store_id` is nullable on the six package tables and `plan_id` is added to schedules and
// categories (each row has exactly one of the two); children reach their plan through their day. Checks, partial uniques,
// plain foreign keys and policies for plan rows are hand edits in 0040.
// ---------------------------------------------------------------------------

import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, pgTable, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { user } from "@liminal-bloom/db/auth-schema";

import { mapCreatedAt, mapStoreIdOptional, mapUpdatedAt, mapVersion } from "./columns";

// A personal schedule (the UI says "schedule"): owner-only tables, no policy for app_store_user (read with the owner `db`).
export const schedulePlans = pgTable(
  "schedule_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // IANA name, checked in zod.
    timeZone: text("time_zone").notNull(),
    version: mapVersion(),
    createdAt: mapCreatedAt(),
    updatedAt: mapUpdatedAt(),
  },
  (t) => [index("schedule_plans_owner_idx").on(t.ownerId), check("schedule_plans_name", sql`char_length(btrim(${t.name})) between 1 and 60`)],
);

export const schedulePlanShares = pgTable(
  "schedule_plan_shares",
  {
    planId: uuid("plan_id")
      .notNull()
      .references(() => schedulePlans.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    // Set when a confirmed account has the address.
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    role: text("role").notNull(),
    createdAt: mapCreatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.planId, t.email] }),
    index("schedule_plan_shares_user_idx").on(t.userId),
    index("schedule_plan_shares_email_idx").on(t.email),
    check("schedule_plan_shares_email", sql`${t.email} = lower(${t.email}) and char_length(${t.email}) <= 254`),
    check("schedule_plan_shares_role", sql`${t.role} in ('editor', 'viewer')`),
  ],
);

export const schedules = pgTable(
  "schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreIdOptional(),
    planId: uuid("plan_id").references(() => schedulePlans.id, { onDelete: "cascade" }),
    // The store's (or plan's) calendar day.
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
    uniqueIndex("schedules_plan_day").on(t.planId, t.day).where(sql`${t.planId} is not null`),
    check("schedules_one_owner", sql`num_nonnulls(${t.storeId}, ${t.planId}) = 1`),
    check("schedules_priorities", sql`${t.priorities} is null or char_length(${t.priorities}) <= 200`),
  ],
);

export const scheduleCategories = pgTable(
  "schedule_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreIdOptional(),
    planId: uuid("plan_id").references(() => schedulePlans.id, { onDelete: "cascade" }),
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
    uniqueIndex("schedule_categories_plan_name_unique").on(t.planId, sql`lower(${t.name})`).where(sql`${t.planId} is not null`),
    check("schedule_categories_one_owner", sql`num_nonnulls(${t.storeId}, ${t.planId}) = 1`),
    check("schedule_categories_name", sql`char_length(btrim(${t.name})) between 1 and 30`),
    check("schedule_categories_hue", sql`${t.hue} between 0 and 359`),
    check("schedule_categories_position", sql`${t.position} >= 0`),
  ],
);

export const scheduleSlots = pgTable(
  "schedule_slots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreIdOptional(),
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
    storeId: mapStoreIdOptional(),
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
    storeId: mapStoreIdOptional(),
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
    // Plain keys (0040): a composite key is skipped when store_id is null, so plan rows rely on these.
    foreignKey({ name: "schedule_blocks_start_plain_fk", columns: [t.startSlotId], foreignColumns: [scheduleSlots.id] }),
    foreignKey({ name: "schedule_blocks_category_plain_fk", columns: [t.categoryId], foreignColumns: [scheduleCategories.id] }).onDelete("set null"),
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
    storeId: mapStoreIdOptional(),
    blockId: uuid("block_id").notNull(),
    personId: uuid("person_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.blockId, t.personId] }),
    foreignKey({ name: "schedule_block_people_block_fk", columns: [t.storeId, t.blockId], foreignColumns: [scheduleBlocks.storeId, scheduleBlocks.id] }).onDelete("cascade"),
    foreignKey({ name: "schedule_block_people_person_fk", columns: [t.storeId, t.personId], foreignColumns: [schedulePeople.storeId, schedulePeople.id] }).onDelete("cascade"),
    foreignKey({ name: "schedule_block_people_block_plain_fk", columns: [t.blockId], foreignColumns: [scheduleBlocks.id] }).onDelete("cascade"),
    foreignKey({ name: "schedule_block_people_person_plain_fk", columns: [t.personId], foreignColumns: [schedulePeople.id] }).onDelete("cascade"),
    index("schedule_block_people_person_idx").on(t.storeId, t.personId),
    index("schedule_block_people_person_id_idx").on(t.personId),
  ],
);
