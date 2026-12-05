-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-edited after `drizzle-kit generate` (as 0037). Tables, columns, indexes, checks and foreign keys are as
-- generated, and so is the snapshot, except where listed. Changed or written by hand, because drizzle-kit cannot
-- express them and does not track them:
--   * The unique indexes on (store_id, id) are created before the foreign keys that target them (drizzle-kit wrote them after, and
--     PostgreSQL refuses a composite foreign key with no unique key to point at).
--   * schedule_blocks_category_fk is ON DELETE SET NULL ("category_id"): a bare SET NULL on the composite key would
--     also null store_id, which is NOT NULL. The column list needs PostgreSQL 15 or later.
--   * schedule_slots_day_start (unique schedule_id, starts_at) is DEFERRABLE INITIALLY DEFERRED, so one save can
--     retime a chain of times (A to B's old start while B moves on); checked at commit, not row by row.
--   * Row-level security: store_isolation (app.store_id) on the seven schedule tables; SELECT, INSERT, UPDATE,
--     DELETE to app_store_user.
--   * Data step: the built-in Store Manager, Assistant Manager and VM Manager roles of every store get the new
--     schedule.edit switch. Custom roles and company-wide copies are untouched, as with any new switch.
CREATE TABLE "schedule_block_tasks" (
	"store_id" text NOT NULL,
	"block_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	CONSTRAINT "schedule_block_tasks_block_id_task_id_pk" PRIMARY KEY("block_id","task_id")
);
--> statement-breakpoint
CREATE TABLE "schedule_block_people" (
	"store_id" text NOT NULL,
	"block_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	CONSTRAINT "schedule_block_people_block_id_person_id_pk" PRIMARY KEY("block_id","person_id")
);
--> statement-breakpoint
CREATE TABLE "schedule_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"schedule_id" uuid NOT NULL,
	"start_slot_id" uuid NOT NULL,
	"span" smallint NOT NULL,
	"label" text NOT NULL,
	"note" text,
	"category_id" uuid,
	"whole_team" boolean DEFAULT false NOT NULL,
	CONSTRAINT "schedule_blocks_span" CHECK ("schedule_blocks"."span" between 1 and 48),
	CONSTRAINT "schedule_blocks_label" CHECK (char_length(btrim("schedule_blocks"."label")) between 1 and 60),
	CONSTRAINT "schedule_blocks_note" CHECK ("schedule_blocks"."note" is null or char_length("schedule_blocks"."note") <= 300)
);
--> statement-breakpoint
CREATE TABLE "schedule_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"name" text NOT NULL,
	"hue" smallint NOT NULL,
	"position" smallint NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_categories_name" CHECK (char_length(btrim("schedule_categories"."name")) between 1 and 30),
	CONSTRAINT "schedule_categories_hue" CHECK ("schedule_categories"."hue" between 0 and 359),
	CONSTRAINT "schedule_categories_position" CHECK ("schedule_categories"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "schedule_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"schedule_id" uuid NOT NULL,
	"name" text NOT NULL,
	"role_label" text,
	"user_id" text,
	"arrives_at" smallint,
	"position" smallint NOT NULL,
	CONSTRAINT "schedule_people_name" CHECK (char_length(btrim("schedule_people"."name")) between 1 and 40),
	CONSTRAINT "schedule_people_role_label" CHECK ("schedule_people"."role_label" is null or char_length("schedule_people"."role_label") <= 30),
	CONSTRAINT "schedule_people_arrives_at" CHECK ("schedule_people"."arrives_at" is null or ("schedule_people"."arrives_at" between 0 and 1435 and "schedule_people"."arrives_at" % 5 = 0)),
	CONSTRAINT "schedule_people_position" CHECK ("schedule_people"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "schedule_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"schedule_id" uuid NOT NULL,
	"starts_at" smallint NOT NULL,
	"ends_at" smallint NOT NULL,
	CONSTRAINT "schedule_slots_day_start" UNIQUE("schedule_id","starts_at") DEFERRABLE INITIALLY DEFERRED,
	CONSTRAINT "schedule_slots_starts_at" CHECK ("schedule_slots"."starts_at" between 0 and 1435),
	CONSTRAINT "schedule_slots_ends_at" CHECK ("schedule_slots"."ends_at" between 5 and 1440),
	CONSTRAINT "schedule_slots_order" CHECK ("schedule_slots"."ends_at" > "schedule_slots"."starts_at"),
	CONSTRAINT "schedule_slots_step" CHECK ("schedule_slots"."starts_at" % 5 = 0 and "schedule_slots"."ends_at" % 5 = 0)
);
--> statement-breakpoint
CREATE TABLE "schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"day" date NOT NULL,
	"priorities" text,
	"created_by_name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedules_store_day" UNIQUE("store_id","day"),
	CONSTRAINT "schedules_priorities" CHECK ("schedules"."priorities" is null or char_length("schedules"."priorities") <= 200)
);
--> statement-breakpoint
CREATE INDEX "schedule_block_tasks_task_idx" ON "schedule_block_tasks" USING btree ("store_id","task_id");--> statement-breakpoint
CREATE INDEX "schedule_block_people_person_idx" ON "schedule_block_people" USING btree ("store_id","person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_blocks_store_id_unique" ON "schedule_blocks" USING btree ("store_id","id");--> statement-breakpoint
CREATE INDEX "schedule_blocks_schedule_idx" ON "schedule_blocks" USING btree ("schedule_id");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_categories_store_id_unique" ON "schedule_categories" USING btree ("store_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_categories_store_name_unique" ON "schedule_categories" USING btree ("store_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_people_store_id_unique" ON "schedule_people" USING btree ("store_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_people_day_user_unique" ON "schedule_people" USING btree ("schedule_id","user_id") WHERE "schedule_people"."user_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_slots_store_id_unique" ON "schedule_slots" USING btree ("store_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "schedules_store_id_unique" ON "schedules" USING btree ("store_id","id");--> statement-breakpoint
ALTER TABLE "schedule_block_tasks" ADD CONSTRAINT "schedule_block_tasks_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_block_tasks" ADD CONSTRAINT "schedule_block_tasks_block_fk" FOREIGN KEY ("store_id","block_id") REFERENCES "public"."schedule_blocks"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_block_tasks" ADD CONSTRAINT "schedule_block_tasks_task_fk" FOREIGN KEY ("store_id","task_id") REFERENCES "public"."tasks"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_block_people" ADD CONSTRAINT "schedule_block_people_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_block_people" ADD CONSTRAINT "schedule_block_people_block_fk" FOREIGN KEY ("store_id","block_id") REFERENCES "public"."schedule_blocks"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_block_people" ADD CONSTRAINT "schedule_block_people_person_fk" FOREIGN KEY ("store_id","person_id") REFERENCES "public"."schedule_people"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_day_fk" FOREIGN KEY ("store_id","schedule_id") REFERENCES "public"."schedules"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_start_fk" FOREIGN KEY ("store_id","start_slot_id") REFERENCES "public"."schedule_slots"("store_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_category_fk" FOREIGN KEY ("store_id","category_id") REFERENCES "public"."schedule_categories"("store_id","id") ON DELETE set null ("category_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_categories" ADD CONSTRAINT "schedule_categories_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_people" ADD CONSTRAINT "schedule_people_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_people" ADD CONSTRAINT "schedule_people_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_people" ADD CONSTRAINT "schedule_people_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_people" ADD CONSTRAINT "schedule_people_day_fk" FOREIGN KEY ("store_id","schedule_id") REFERENCES "public"."schedules"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_slots" ADD CONSTRAINT "schedule_slots_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_slots" ADD CONSTRAINT "schedule_slots_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_slots" ADD CONSTRAINT "schedule_slots_day_fk" FOREIGN KEY ("store_id","schedule_id") REFERENCES "public"."schedules"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "schedules" TO app_store_user;--> statement-breakpoint
ALTER TABLE "schedules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "schedules" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "schedule_categories" TO app_store_user;--> statement-breakpoint
ALTER TABLE "schedule_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "schedule_categories" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "schedule_slots" TO app_store_user;--> statement-breakpoint
ALTER TABLE "schedule_slots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "schedule_slots" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "schedule_people" TO app_store_user;--> statement-breakpoint
ALTER TABLE "schedule_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "schedule_people" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "schedule_blocks" TO app_store_user;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "schedule_blocks" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "schedule_block_people" TO app_store_user;--> statement-breakpoint
ALTER TABLE "schedule_block_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "schedule_block_people" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "schedule_block_tasks" TO app_store_user;--> statement-breakpoint
ALTER TABLE "schedule_block_tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "schedule_block_tasks" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
UPDATE "role_definitions" SET "switches" = array_append("switches", 'schedule.edit')
WHERE "builtin" IN ('store_manager', 'assistant_manager', 'vm_manager') AND NOT ('schedule.edit' = ANY("switches"));
