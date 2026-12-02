CREATE TYPE "public"."review_state" AS ENUM('waiting', 'changes_requested', 'withdrawn', 'published', 'ended');--> statement-breakpoint
CREATE TABLE "planogram_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"planogram_id" uuid NOT NULL,
	"adjustment_id" uuid,
	"state" "review_state" DEFAULT 'waiting' NOT NULL,
	"draft_version" integer NOT NULL,
	"sent_by" text,
	"sent_by_name" text NOT NULL,
	"sent_note" text,
	"decided_by" text,
	"decided_by_name" text,
	"decided_note" text,
	"decided_at" timestamp with time zone,
	"ended_reason" text,
	"draft_ended" boolean DEFAULT false NOT NULL,
	"published_number" integer,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planogram_reviews_decided_at" CHECK (("planogram_reviews"."decided_at" is null) = ("planogram_reviews"."state" = 'waiting')),
	CONSTRAINT "planogram_reviews_sent_note" CHECK (char_length("planogram_reviews"."sent_note") <= 300),
	CONSTRAINT "planogram_reviews_decided_note" CHECK (char_length("planogram_reviews"."decided_note") <= 300),
	CONSTRAINT "planogram_reviews_ended_reason_known" CHECK ("planogram_reviews"."ended_reason" is null or "planogram_reviews"."ended_reason" = 'new_version'),
	CONSTRAINT "planogram_reviews_ended_reason" CHECK (("planogram_reviews"."state" = 'ended') = ("planogram_reviews"."ended_reason" is not null)),
	CONSTRAINT "planogram_reviews_changes_note" CHECK ("planogram_reviews"."state" <> 'changes_requested' or "planogram_reviews"."decided_note" is not null)
);
--> statement-breakpoint
ALTER TABLE "planogram_reviews" ADD CONSTRAINT "planogram_reviews_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planogram_reviews" ADD CONSTRAINT "planogram_reviews_sent_by_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planogram_reviews" ADD CONSTRAINT "planogram_reviews_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planogram_reviews" ADD CONSTRAINT "planogram_reviews_planogram_fk" FOREIGN KEY ("store_id","planogram_id") REFERENCES "public"."planograms"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planogram_reviews" ADD CONSTRAINT "planogram_reviews_adjustment_fk" FOREIGN KEY ("store_id","adjustment_id") REFERENCES "public"."planogram_adjustments"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planogram_reviews_store_state_idx" ON "planogram_reviews" USING btree ("store_id","state","created_at");--> statement-breakpoint
CREATE INDEX "planogram_reviews_store_planogram_idx" ON "planogram_reviews" USING btree ("store_id","planogram_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "planogram_reviews_adjustment_idx" ON "planogram_reviews" USING btree ("adjustment_id") WHERE "planogram_reviews"."adjustment_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "planogram_reviews_one_waiting_planogram" ON "planogram_reviews" USING btree ("planogram_id") WHERE "planogram_reviews"."state" = 'waiting' and "planogram_reviews"."adjustment_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "planogram_reviews_one_waiting_adjustment" ON "planogram_reviews" USING btree ("adjustment_id") WHERE "planogram_reviews"."state" = 'waiting';--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "planogram_reviews" TO app_store_user;--> statement-breakpoint
ALTER TABLE "planogram_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "planogram_reviews" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));
