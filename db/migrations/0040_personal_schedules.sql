-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-edited after `drizzle-kit generate` (as 0038). Tables, columns, indexes, checks, the partial uniques and the plain
-- foreign keys are as generated, and so is the snapshot, except where listed. Written by hand, because drizzle-kit cannot
-- express them and does not track them:
--   * Row-level security on schedule_plans and schedule_plan_shares with NO policy and NO grant to app_store_user: owner-only,
--     read and written by packages/scheduler/src/plans.ts with the owner connection (as store_keys, 0032).
--   * plan_isolation, a second permissive policy next to store_isolation, on the six package tables (SELECT, INSERT, UPDATE,
--     DELETE to app_store_user, USING and WITH CHECK). schedules and schedule_categories match app.plan_id; slots, people and
--     blocks match their day through `schedule_id in (select id from schedules)` (the inner select is itself filtered by
--     schedules' policies); block_people through `block_id in (select id from schedule_blocks)`. Under withStore app.plan_id
--     is unset and the policy is NULL (denies); under withPlan app.store_id is unset and store_isolation is NULL (denies).
--     The four child policies also require `store_id is null` and a set app.plan_id: without the latter a store session (whose day is
--     visible through the inner select) could insert a store_id-null child row.
--   * store_isolation is unchanged: a store row still matches app.store_id; a plan row's NULL store_id never does.
--   * Nothing is dropped. The composite (store_id, ...) foreign keys stay (MATCH SIMPLE skips them when store_id is null); the
--     plain foreign keys (block_people block and person, blocks start slot and category set null) carry plan rows.
--   * The num_nonnulls checks (exactly one of store_id / plan_id) are generated; they hold for every existing row.
CREATE TABLE "schedule_plan_shares" (
	"plan_id" uuid NOT NULL,
	"email" text NOT NULL,
	"user_id" text,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_plan_shares_plan_id_email_pk" PRIMARY KEY("plan_id","email"),
	CONSTRAINT "schedule_plan_shares_email" CHECK ("schedule_plan_shares"."email" = lower("schedule_plan_shares"."email") and char_length("schedule_plan_shares"."email") <= 254),
	CONSTRAINT "schedule_plan_shares_role" CHECK ("schedule_plan_shares"."role" in ('editor', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "schedule_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"time_zone" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_plans_name" CHECK (char_length(btrim("schedule_plans"."name")) between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "schedule_block_people" ALTER COLUMN "store_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ALTER COLUMN "store_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_categories" ALTER COLUMN "store_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_people" ALTER COLUMN "store_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_slots" ALTER COLUMN "store_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedules" ALTER COLUMN "store_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_categories" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "schedule_plan_shares" ADD CONSTRAINT "schedule_plan_shares_plan_id_schedule_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."schedule_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_plan_shares" ADD CONSTRAINT "schedule_plan_shares_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_plans" ADD CONSTRAINT "schedule_plans_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "schedule_plan_shares_user_idx" ON "schedule_plan_shares" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "schedule_plan_shares_email_idx" ON "schedule_plan_shares" USING btree ("email");--> statement-breakpoint
CREATE INDEX "schedule_plans_owner_idx" ON "schedule_plans" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "schedule_block_people" ADD CONSTRAINT "schedule_block_people_block_plain_fk" FOREIGN KEY ("block_id") REFERENCES "public"."schedule_blocks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_block_people" ADD CONSTRAINT "schedule_block_people_person_plain_fk" FOREIGN KEY ("person_id") REFERENCES "public"."schedule_people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_start_plain_fk" FOREIGN KEY ("start_slot_id") REFERENCES "public"."schedule_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_category_plain_fk" FOREIGN KEY ("category_id") REFERENCES "public"."schedule_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_categories" ADD CONSTRAINT "schedule_categories_plan_id_schedule_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."schedule_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_plan_id_schedule_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."schedule_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "schedule_block_people_person_id_idx" ON "schedule_block_people" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_categories_plan_name_unique" ON "schedule_categories" USING btree ("plan_id",lower("name")) WHERE "schedule_categories"."plan_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "schedules_plan_day" ON "schedules" USING btree ("plan_id","day") WHERE "schedules"."plan_id" is not null;--> statement-breakpoint
ALTER TABLE "schedule_categories" ADD CONSTRAINT "schedule_categories_one_owner" CHECK (num_nonnulls("schedule_categories"."store_id", "schedule_categories"."plan_id") = 1);--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_one_owner" CHECK (num_nonnulls("schedules"."store_id", "schedules"."plan_id") = 1);;--> statement-breakpoint
ALTER TABLE "schedule_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "schedule_plan_shares" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "plan_isolation" ON "schedules" TO app_store_user USING (plan_id = nullif(current_setting('app.plan_id', true), '')::uuid) WITH CHECK (plan_id = nullif(current_setting('app.plan_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "plan_isolation" ON "schedule_categories" TO app_store_user USING (plan_id = nullif(current_setting('app.plan_id', true), '')::uuid) WITH CHECK (plan_id = nullif(current_setting('app.plan_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "plan_isolation" ON "schedule_slots" TO app_store_user USING (store_id is null and nullif(current_setting('app.plan_id', true), '') is not null and schedule_id in (select id from schedules)) WITH CHECK (store_id is null and nullif(current_setting('app.plan_id', true), '') is not null and schedule_id in (select id from schedules));
--> statement-breakpoint
CREATE POLICY "plan_isolation" ON "schedule_people" TO app_store_user USING (store_id is null and nullif(current_setting('app.plan_id', true), '') is not null and schedule_id in (select id from schedules)) WITH CHECK (store_id is null and nullif(current_setting('app.plan_id', true), '') is not null and schedule_id in (select id from schedules));
--> statement-breakpoint
CREATE POLICY "plan_isolation" ON "schedule_blocks" TO app_store_user USING (store_id is null and nullif(current_setting('app.plan_id', true), '') is not null and schedule_id in (select id from schedules)) WITH CHECK (store_id is null and nullif(current_setting('app.plan_id', true), '') is not null and schedule_id in (select id from schedules));
--> statement-breakpoint
CREATE POLICY "plan_isolation" ON "schedule_block_people" TO app_store_user USING (store_id is null and nullif(current_setting('app.plan_id', true), '') is not null and block_id in (select id from schedule_blocks)) WITH CHECK (store_id is null and nullif(current_setting('app.plan_id', true), '') is not null and block_id in (select id from schedule_blocks));
