// ---------------------------------------------------------------------------
// AI connection (docs/superpowers/specs/2026-12-03-0.8.7-ai-connection-design.md §3): one connection per
// store (provider, the key sealed with the store's key, its last 4, the chosen model, an optional daily
// limit per person) and a log row for every request made through it. Names are copied in because
// app_store_user cannot read the user table. Grants (no select on sealed_key), RLS and the data step are
// added by hand in 0042, as in 0030.
// ---------------------------------------------------------------------------

import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { organization, user } from "../auth-schema";

import { mapCreatedAt, mapStoreId, mapUpdatedAt, mapVersion } from "./columns";

export const aiProvider = pgEnum("ai_provider", ["anthropic"]);

/** `pending` is the reservation written before the call; `capped` is a refusal at the daily limit (never counted). */
export const aiOutcome = pgEnum("ai_outcome", ["pending", "ok", "capped", "key_rejected", "rate_limited", "model_unavailable", "provider_error", "timeout", "bad_response"]);

export const storeAiConnections = pgTable(
  "store_ai_connections",
  {
    storeId: text("store_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: aiProvider("provider").notNull(),
    // "k<n>.<base64>" from encryptForStore; the store role cannot select it (column grant).
    sealedKey: text("sealed_key").notNull(),
    keyLast4: text("key_last4").notNull(),
    model: text("model").notNull(),
    dailyCap: integer("daily_cap"),
    connectedByName: text("connected_by_name").notNull(),
    version: mapVersion(),
    createdAt: mapCreatedAt(),
    updatedAt: mapUpdatedAt(),
  },
  (t) => [
    check("store_ai_connections_last4", sql`length(${t.keyLast4}) = 4`),
    check("store_ai_connections_model", sql`length(${t.model}) between 1 and 100`),
    check("store_ai_connections_cap", sql`${t.dailyCap} is null or ${t.dailyCap} between 1 and 500`),
  ],
);

export const aiRequests = pgTable(
  "ai_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreId(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    personName: text("person_name").notNull(),
    provider: aiProvider("provider").notNull(),
    model: text("model").notNull(),
    purpose: text("purpose").notNull(),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    outcome: aiOutcome("outcome").notNull().default("pending"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("ai_requests_store_time").on(t.storeId, t.startedAt),
    index("ai_requests_started_idx").on(t.startedAt),
    index("ai_requests_person_time").on(t.storeId, t.userId, t.startedAt),
    check("ai_requests_purpose", sql`${t.purpose} ~ '^[a-z][a-z_]{1,30}$'`),
    check("ai_requests_tokens", sql`${t.tokensIn} >= 0 and ${t.tokensOut} >= 0`),
    check("ai_requests_finished", sql`(${t.outcome} = 'pending') = (${t.finishedAt} is null)`),
  ],
);
