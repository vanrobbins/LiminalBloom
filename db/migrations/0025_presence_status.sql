-- Migration 0025 (0.7.2b): presence status. Additive: status (online, away, dnd; default online),
-- status_text (60 chars max, nullable) and last_seen_at on account_settings. Nothing is dropped or
-- backfilled, and RLS is unchanged from 0024: row-level security on with no policy and no grant,
-- so app_store_user still reads nothing.
ALTER TABLE "account_settings" ADD COLUMN "status" text DEFAULT 'online' NOT NULL;--> statement-breakpoint
ALTER TABLE "account_settings" ADD COLUMN "status_text" text;--> statement-breakpoint
ALTER TABLE "account_settings" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "account_settings" ADD CONSTRAINT "account_settings_status" CHECK ("account_settings"."status" in ('online', 'away', 'dnd'));--> statement-breakpoint
ALTER TABLE "account_settings" ADD CONSTRAINT "account_settings_status_text_length" CHECK ("account_settings"."status_text" is null or char_length("account_settings"."status_text") <= 60);