// ---------------------------------------------------------------------------
// Tasks (docs/superpowers/specs/2026-12-03-0.8.1-tasks-design.md §3): work for one person with an optional due date,
// optionally about a planogram or its Quick Adjust. Overdue is never stored (due date against the store's today).
// Completing a linked task writes the "set on the floor" columns on planograms / planogram_adjustments.
// Names are copied in because app_store_user cannot read the user table. Grants, RLS and the
// adjustment foreign key's column list are added by hand in 0037, as in 0029.
// ---------------------------------------------------------------------------

import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { user } from "../auth-schema";

import { planogramAdjustments } from "./adjustments";
import { mapCreatedAt, mapStoreId, mapUpdatedAt, mapVersion } from "./columns";
import { planograms } from "./planograms";

export const taskState = pgEnum("task_state", ["not_started", "in_progress", "complete"]);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreId(),
    title: text("title").notNull(),
    note: text("note"),
    planogramId: uuid("planogram_id"),
    // Implies planogram_id. Set null when the Quick Adjust draft is discarded (by hand in 0037).
    adjustmentId: uuid("adjustment_id"),
    assignedTo: text("assigned_to").references(() => user.id, { onDelete: "set null" }),
    assignedToName: text("assigned_to_name"),
    // A calendar day, as planograms.due_date.
    dueDate: date("due_date"),
    state: taskState("state").notNull().default("not_started"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedBy: text("completed_by").references(() => user.id, { onDelete: "set null" }),
    completedByName: text("completed_by_name"),
    // The planogram's published number this task marked set (linked planogram tasks only).
    setVersion: integer("set_version"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdByName: text("created_by_name").notNull(),
    version: mapVersion(),
    createdAt: mapCreatedAt(),
    updatedAt: mapUpdatedAt(),
  },
  (t) => [
    // The target of schedule_block_tasks' composite FK (0.8.2).
    uniqueIndex("tasks_store_id_unique").on(t.storeId, t.id),
    index("tasks_store_state_due_idx").on(t.storeId, t.state, t.dueDate),
    index("tasks_store_assignee_idx").on(t.storeId, t.assignedTo, t.state),
    index("tasks_planogram_idx").on(t.planogramId).where(sql`${t.planogramId} is not null`),
    index("tasks_adjustment_idx").on(t.adjustmentId).where(sql`${t.adjustmentId} is not null`),
    foreignKey({
      name: "tasks_planogram_fk",
      columns: [t.storeId, t.planogramId],
      foreignColumns: [planograms.storeId, planograms.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "tasks_adjustment_fk",
      columns: [t.storeId, t.adjustmentId],
      foreignColumns: [planogramAdjustments.storeId, planogramAdjustments.id],
    }).onDelete("set null"),
    check("tasks_title", sql`char_length(btrim(${t.title})) between 1 and 120`),
    check("tasks_note", sql`${t.note} is null or char_length(${t.note}) <= 500`),
    check("tasks_adjustment_link", sql`${t.adjustmentId} is null or ${t.planogramId} is not null`),
    check("tasks_assignee_name", sql`${t.assignedTo} is null or ${t.assignedToName} is not null`),
    check("tasks_completed", sql`(${t.state} = 'complete') = (${t.completedAt} is not null)`),
    check("tasks_completed_name", sql`${t.completedAt} is null or ${t.completedByName} is not null`),
    check("tasks_started", sql`${t.state} = 'not_started' or ${t.startedAt} is not null or ${t.state} = 'complete'`),
    check("tasks_set_version", sql`${t.setVersion} is null or (${t.setVersion} >= 1 and ${t.state} = 'complete' and ${t.planogramId} is not null)`),
  ],
);
