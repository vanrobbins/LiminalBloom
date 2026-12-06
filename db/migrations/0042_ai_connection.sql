CREATE TYPE "public"."ai_outcome" AS ENUM('pending', 'ok', 'capped', 'key_rejected', 'rate_limited', 'model_unavailable', 'provider_error', 'timeout', 'bad_response');--> statement-breakpoint
CREATE TYPE "public"."ai_provider" AS ENUM('anthropic');--> statement-breakpoint
CREATE TABLE "ai_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"user_id" text,
	"person_name" text NOT NULL,
	"provider" "ai_provider" NOT NULL,
	"model" text NOT NULL,
	"purpose" text NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"outcome" "ai_outcome" DEFAULT 'pending' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "ai_requests_purpose" CHECK ("ai_requests"."purpose" ~ '^[a-z][a-z_]{1,30}$'),
	CONSTRAINT "ai_requests_tokens" CHECK ("ai_requests"."tokens_in" >= 0 and "ai_requests"."tokens_out" >= 0),
	CONSTRAINT "ai_requests_finished" CHECK (("ai_requests"."outcome" = 'pending') = ("ai_requests"."finished_at" is null))
);
--> statement-breakpoint
CREATE TABLE "store_ai_connections" (
	"store_id" text PRIMARY KEY NOT NULL,
	"provider" "ai_provider" NOT NULL,
	"sealed_key" text NOT NULL,
	"key_last4" text NOT NULL,
	"model" text NOT NULL,
	"daily_cap" integer,
	"connected_by_name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_ai_connections_last4" CHECK (length("store_ai_connections"."key_last4") = 4),
	CONSTRAINT "store_ai_connections_model" CHECK (length("store_ai_connections"."model") between 1 and 100),
	CONSTRAINT "store_ai_connections_cap" CHECK ("store_ai_connections"."daily_cap" is null or "store_ai_connections"."daily_cap" between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_ai_connections" ADD CONSTRAINT "store_ai_connections_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_requests_store_time" ON "ai_requests" USING btree ("store_id","started_at");--> statement-breakpoint
CREATE INDEX "ai_requests_person_time" ON "ai_requests" USING btree ("store_id","user_id","started_at");--> statement-breakpoint
-- Hand-written after `drizzle-kit generate` (0.8.7 spec §3, as 0029/0030); everything above is as generated.
--   * The store role reads every column of store_ai_connections EXCEPT sealed_key (column grant): only lib/ai/key.ts reads the
--     key, with the owner connection. Anything else that selects it fails with "permission denied" instead of shipping ciphertext.
--   * ai_requests: select, insert and an update of only the four columns a finished request changes; no delete (the store's
--     cascade removes the rows).
--   * Row-level security on both tables, as 0030.
--   * Data step: the built-in Store Manager gets `ai.connect` (0028's pattern). Custom roles and company copies are untouched.
GRANT SELECT ("store_id", "provider", "key_last4", "model", "daily_cap", "connected_by_name", "version", "created_at", "updated_at") ON "store_ai_connections" TO app_store_user;--> statement-breakpoint
GRANT INSERT, UPDATE, DELETE ON "store_ai_connections" TO app_store_user;--> statement-breakpoint
GRANT SELECT, INSERT ON "ai_requests" TO app_store_user;--> statement-breakpoint
GRANT UPDATE ("outcome", "tokens_in", "tokens_out", "finished_at") ON "ai_requests" TO app_store_user;--> statement-breakpoint
ALTER TABLE "store_ai_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "store_ai_connections" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
CREATE POLICY "store_isolation" ON "ai_requests" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
UPDATE "role_definitions" SET "switches" = array_append("switches", 'ai.connect') WHERE "builtin" = 'store_manager' AND NOT ('ai.connect' = ANY("switches"));
