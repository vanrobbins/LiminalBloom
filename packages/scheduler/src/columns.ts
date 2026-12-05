// Column helpers for the scheduler tables: copies of the app's db/schema/columns.ts, because a package never imports `@/`.

import { integer, text, timestamp } from "drizzle-orm/pg-core";

import { organization } from "@liminal-bloom/db/auth-schema";

export const mapStoreId = () =>
  text("store_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });
/** The store of a store row; null on a personal plan's rows (0040), where `plan_id` is set instead. */
export const mapStoreIdOptional = () => text("store_id").references(() => organization.id, { onDelete: "cascade" });
export const mapVersion = () => integer("version").notNull().default(1);
export const mapCreatedAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
export const mapUpdatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
