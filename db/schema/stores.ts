// The record of a deleted store (0.8.10 spec §3.1). No foreign key to the store: the row outlives it. Owner-only: row-level
// security with no policy and no grant, and a trigger (migration 0044) that refuses delete, truncate and any update but the
// cleanup columns. `rooms` and `catalog_id` are what the after-commit sweep needs to clean Blob and realtime rooms.

import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { user } from "../auth-schema";

import { mapCreatedAt } from "./columns";

export type StoreDeletionCounts = { products: number; planograms: number; fixtures: number; people: number };

export const storeDeletions = pgTable(
  "store_deletions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: text("store_id").notNull(),
    storeName: text("store_name").notNull(),
    storeSlug: text("store_slug").notNull(),
    // Null = a standalone store.
    companyId: text("company_id"),
    // A standalone store's own catalog, for its Blob prefix; null for a company store.
    catalogId: uuid("catalog_id"),
    rooms: text("rooms").array().notNull(),
    via: text("via").notNull(),
    deletedBy: text("deleted_by").references(() => user.id, { onDelete: "set null" }),
    deletedByName: text("deleted_by_name").notNull(),
    reason: text("reason"),
    counts: jsonb("counts").$type<StoreDeletionCounts>().notNull(),
    cleanupDoneAt: timestamp("cleanup_done_at", { withTimezone: true }),
    cleanupTries: integer("cleanup_tries").notNull().default(0),
    createdAt: mapCreatedAt(),
  },
  (t) => [
    index("store_deletions_cleanup_idx").on(t.cleanupDoneAt, t.createdAt).where(sql`${t.cleanupDoneAt} is null`),
    check("store_deletions_via", sql`${t.via} in ('store', 'company', 'admin')`),
    check("store_deletions_reason", sql`(${t.via} = 'admin') = (${t.reason} is not null)`),
  ],
);

export type StoreDeletion = typeof storeDeletions.$inferSelect;
