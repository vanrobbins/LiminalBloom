// A person's own account settings (0.7.2a). A missing row = defaults. Row-level security is on with
// no policy and no grant to app_store_user, so the store role reads nothing; rows are written as the
// table owner with the user id filtered by hand, like company_invitations (DECISIONS 11-12).

import { boolean, pgTable, text } from "drizzle-orm/pg-core";

import { user } from "../auth-schema";

import { mapUpdatedAt } from "./columns";

export const accountSettings = pgTable("account_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  inAppInvitations: boolean("in_app_invitations").notNull().default(true),
  updatedAt: mapUpdatedAt(),
});
