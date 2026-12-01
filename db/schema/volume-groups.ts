// A company's store groups, e.g. Low / Medium / High (0.7.4 spec 3.1). Row-level security on, no
// policy and no grant (migration 0028): read and written as the table owner after the company guard.
// companies.ts and this file import each other; each uses the other only inside a callback.

import { sql } from "drizzle-orm";
import { check, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";

import { mapCreatedAt, mapUpdatedAt, mapVersion } from "./columns";
import { companies } from "./companies";

export const volumeGroups = pgTable(
  "volume_groups",
  {
    id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
    companyId: text("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    version: mapVersion(),
    createdAt: mapCreatedAt(),
    updatedAt: mapUpdatedAt(),
  },
  (t) => [
    // The target of store_profiles' key: a store can only be given a group of its own company.
    unique("volume_groups_company_id_unique").on(t.companyId, t.id),
    uniqueIndex("volume_groups_company_name_unique").on(t.companyId, sql`lower(${t.name})`),
    check("volume_groups_name_length", sql`char_length(${t.name}) between 1 and 40`),
  ],
);

export type VolumeGroup = typeof volumeGroups.$inferSelect;
