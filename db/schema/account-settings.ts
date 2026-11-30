// A person's own account settings (0.7.2a). A missing row = defaults. Row-level security is on with
// no policy and no grant to app_store_user, so the store role reads nothing; rows are written as the
// table owner with the user id filtered by hand, like company_invitations (DECISIONS 11-12).
// 0.7.2b adds own status (online, away, dnd), a status text and last seen (migration 0025).

import { sql } from "drizzle-orm";
import { boolean, check, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "../auth-schema";

import { mapUpdatedAt } from "./columns";

export const accountSettings = pgTable(
  "account_settings",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    inAppInvitations: boolean("in_app_invitations").notNull().default(true),
    status: text("status").notNull().default("online"),
    statusText: text("status_text"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    updatedAt: mapUpdatedAt(),
  },
  (t) => [
    check("account_settings_status", sql`${t.status} in ('online', 'away', 'dnd')`),
    check("account_settings_status_text_length", sql`${t.statusText} is null or char_length(${t.statusText}) <= 60`),
  ],
);
