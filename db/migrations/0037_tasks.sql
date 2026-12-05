-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-edited after `drizzle-kit generate` (as 0028). Tables, columns, enum, indexes, checks and
-- foreign keys are as generated, and so is the snapshot, except where listed. Changed or written
-- by hand, because drizzle-kit cannot express them and does not track them:
--   * tasks_adjustment_fk is ON DELETE SET NULL ("adjustment_id"): a bare SET NULL on the composite key
--     would also null store_id, which is NOT NULL. The column list needs PostgreSQL 15 or later.
--   * Row-level security: store_isolation (app.store_id) on tasks; SELECT, INSERT, UPDATE, DELETE to app_store_user.
--   * Data step: the built-in Store Manager, Assistant Manager and VM Manager roles of every store get the new
--     tasks.manage switch. Custom roles and company-wide copies are untouched, as with any new switch.
CREATE TYPE "public"."task_state" AS ENUM('not_started', 'in_progress', 'complete');--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"planogram_id" uuid,
	"adjustment_id" uuid,
	"assigned_to" text,
	"assigned_to_name" text,
	"due_date" date,
	"state" "task_state" DEFAULT 'not_started' NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"completed_by" text,
	"completed_by_name" text,
	"set_version" integer,
	"created_by" text,
	"created_by_name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_title" CHECK (char_length(btrim("tasks"."title")) between 1 and 120),
	CONSTRAINT "tasks_note" CHECK ("tasks"."note" is null or char_length("tasks"."note") <= 500),
	CONSTRAINT "tasks_adjustment_link" CHECK ("tasks"."adjustment_id" is null or "tasks"."planogram_id" is not null),
	CONSTRAINT "tasks_assignee_name" CHECK ("tasks"."assigned_to" is null or "tasks"."assigned_to_name" is not null),
	CONSTRAINT "tasks_completed" CHECK (("tasks"."state" = 'complete') = ("tasks"."completed_at" is not null)),
	CONSTRAINT "tasks_completed_name" CHECK ("tasks"."completed_at" is null or "tasks"."completed_by_name" is not null),
	CONSTRAINT "tasks_started" CHECK ("tasks"."state" = 'not_started' or "tasks"."started_at" is not null or "tasks"."state" = 'complete'),
	CONSTRAINT "tasks_set_version" CHECK ("tasks"."set_version" is null or ("tasks"."set_version" >= 1 and "tasks"."state" = 'complete' and "tasks"."planogram_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "planogram_adjustments" ADD COLUMN "floor_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "planogram_adjustments" ADD COLUMN "floor_set_by_name" text;--> statement-breakpoint
ALTER TABLE "planograms" ADD COLUMN "floor_set_version" integer;--> statement-breakpoint
ALTER TABLE "planograms" ADD COLUMN "floor_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "planograms" ADD COLUMN "floor_set_by_name" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assigned_to_user_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_completed_by_user_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_planogram_fk" FOREIGN KEY ("store_id","planogram_id") REFERENCES "public"."planograms"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_adjustment_fk" FOREIGN KEY ("store_id","adjustment_id") REFERENCES "public"."planogram_adjustments"("store_id","id") ON DELETE set null ("adjustment_id") ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_store_id_unique" ON "tasks" USING btree ("store_id","id");--> statement-breakpoint
CREATE INDEX "tasks_store_state_due_idx" ON "tasks" USING btree ("store_id","state","due_date");--> statement-breakpoint
CREATE INDEX "tasks_store_assignee_idx" ON "tasks" USING btree ("store_id","assigned_to","state");--> statement-breakpoint
CREATE INDEX "tasks_planogram_idx" ON "tasks" USING btree ("planogram_id") WHERE "tasks"."planogram_id" is not null;--> statement-breakpoint
CREATE INDEX "tasks_adjustment_idx" ON "tasks" USING btree ("adjustment_id") WHERE "tasks"."adjustment_id" is not null;--> statement-breakpoint
ALTER TABLE "planogram_adjustments" ADD CONSTRAINT "planogram_adjustments_floor_set" CHECK (("planogram_adjustments"."floor_set_at" is null) = ("planogram_adjustments"."floor_set_by_name" is null) and ("planogram_adjustments"."floor_set_at" is null or "planogram_adjustments"."state" <> 'draft'));--> statement-breakpoint
ALTER TABLE "planograms" ADD CONSTRAINT "planograms_floor_set" CHECK (("planograms"."floor_set_version" is null) = ("planograms"."floor_set_at" is null) and ("planograms"."floor_set_at" is null) = ("planograms"."floor_set_by_name" is null) and ("planograms"."floor_set_version" is null or "planograms"."floor_set_version" >= 1));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "tasks" TO app_store_user;--> statement-breakpoint
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "tasks" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
UPDATE "role_definitions" SET "switches" = array_append("switches", 'tasks.manage')
WHERE "builtin" IN ('store_manager', 'assistant_manager', 'vm_manager') AND NOT ('tasks.manage' = ANY("switches"));
