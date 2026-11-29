// Roles a company sets for all its stores (0.7.1d, spec 2). Migration 0023 adds what drizzle-kit
// cannot write: the rank constraint is DEFERRABLE INITIALLY IMMEDIATE (as role_definitions' is, 0018),
// so ranks can be renumbered in one statement, and row-level security with no policy and no grant,
// so the store role reads nothing. Each store holds a copy in role_definitions.company_role_id.

import { sql } from "drizzle-orm";
import { boolean, check, integer, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { mapCreatedAt, mapUpdatedAt, mapVersion } from "./columns";

export const companyWideRoles = pgTable(
  "company_wide_roles",
  {
    id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
    companyId: text("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Above 100: the built-ins sit at 100 to 500 in every store and this ladder is placed among them.
    rank: integer("rank").notNull(),
    switches: text("switches").array().notNull(),
    requiresTwoFactor: boolean("requires_two_factor").notNull().default(false),
    version: mapVersion(),
    createdAt: mapCreatedAt(),
    updatedAt: mapUpdatedAt(),
  },
  (t) => [
    // Migration 0023 makes this DEFERRABLE INITIALLY IMMEDIATE.
    unique("company_wide_roles_rank_unique").on(t.companyId, t.rank),
    uniqueIndex("company_wide_roles_name_unique").on(t.companyId, sql`lower(${t.name})`),
    check("company_wide_roles_rank_below", sql`${t.rank} > 100`),
    check("company_wide_roles_name_length", sql`char_length(${t.name}) between 1 and 40`),
  ],
);

export type CompanyWideRole = typeof companyWideRoles.$inferSelect;
