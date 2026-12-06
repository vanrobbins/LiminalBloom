// ---------------------------------------------------------------------------
// Store setup skips (docs/superpowers/specs/2026-12-03-0.8.9-walkthrough-design.md §3): only a skipped step is stored;
// whether a step is done is read from the store's data every time. The name is copied in because app_store_user cannot
// read the user table. RLS, the policy and the grants are added by hand in 0043, as in 0030.
// ---------------------------------------------------------------------------

import { sql } from "drizzle-orm";
import { check, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "../auth-schema";

import { mapStoreId } from "./columns";

export const storeSetupSkips = pgTable(
  "store_setup_skips",
  {
    storeId: mapStoreId(),
    step: text("step").notNull(),
    skippedBy: text("skipped_by").references(() => user.id, { onDelete: "set null" }),
    skippedByName: text("skipped_by_name").notNull(),
    skippedAt: timestamp("skipped_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.storeId, t.step] }), check("store_setup_skips_step", sql`${t.step} in ('map','fixtures','products','planogram','team','ai')`)],
);
