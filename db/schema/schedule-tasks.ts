// ---------------------------------------------------------------------------
// Tasks linked to VM schedule blocks (0.8.2 spec §4.1). An app table, not a package one: the scheduler package never
// imports tasks. Both foreign keys are composite on store_id, so a link can't cross stores. Grants and RLS by hand in 0038.
// ---------------------------------------------------------------------------

import { foreignKey, index, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";

import { scheduleBlocks } from "@liminal-bloom/scheduler/schema";

import { mapStoreId } from "./columns";
import { tasks } from "./tasks";

export const scheduleBlockTasks = pgTable(
  "schedule_block_tasks",
  {
    storeId: mapStoreId(),
    blockId: uuid("block_id").notNull(),
    taskId: uuid("task_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.blockId, t.taskId] }),
    foreignKey({ name: "schedule_block_tasks_block_fk", columns: [t.storeId, t.blockId], foreignColumns: [scheduleBlocks.storeId, scheduleBlocks.id] }).onDelete("cascade"),
    foreignKey({ name: "schedule_block_tasks_task_fk", columns: [t.storeId, t.taskId], foreignColumns: [tasks.storeId, tasks.id] }).onDelete("cascade"),
    index("schedule_block_tasks_task_idx").on(t.storeId, t.taskId),
  ],
);
