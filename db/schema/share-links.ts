// ---------------------------------------------------------------------------
// Share links (docs/superpowers/specs/2026-12-01-0.7.6-print-share-design.md §3): one row is one
// public read-only link to a planogram's published version. Only the hash of the secret is stored.
// Names are copied in because app_store_user cannot read the user table. Grants and RLS are added
// by hand in 0030, as in 0029.
// ---------------------------------------------------------------------------

import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { user } from "../auth-schema";

import { mapCreatedAt, mapStoreId } from "./columns";
import { planograms } from "./planograms";

export const planogramShareLinks = pgTable(
  "planogram_share_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreId(),
    planogramId: uuid("planogram_id").notNull(),
    // sha-256 hex of the secret; the secret is never stored.
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdByName: text("created_by_name").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    turnedOffAt: timestamp("turned_off_at", { withTimezone: true }),
    turnedOffByName: text("turned_off_by_name"),
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
    openCount: integer("open_count").notNull().default(0),
    createdAt: mapCreatedAt(),
  },
  (t) => [
    index("planogram_share_links_store_planogram_idx").on(t.storeId, t.planogramId, t.expiresAt),
    foreignKey({
      name: "planogram_share_links_planogram_fk",
      columns: [t.storeId, t.planogramId],
      foreignColumns: [planograms.storeId, planograms.id],
    }).onDelete("cascade"),
    check("planogram_share_links_expiry", sql`${t.expiresAt} > ${t.createdAt} and ${t.expiresAt} <= ${t.createdAt} + interval '30 days 1 hour'`),
    check("planogram_share_links_turned_off", sql`(${t.turnedOffAt} is null) = (${t.turnedOffByName} is null)`),
  ],
);
