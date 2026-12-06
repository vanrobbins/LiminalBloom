CREATE TABLE "store_setup_skips" (
	"store_id" text NOT NULL,
	"step" text NOT NULL,
	"skipped_by" text,
	"skipped_by_name" text NOT NULL,
	"skipped_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_setup_skips_store_id_step_pk" PRIMARY KEY("store_id","step"),
	CONSTRAINT "store_setup_skips_step" CHECK ("store_setup_skips"."step" in ('map','fixtures','products','planogram','team','ai'))
);
--> statement-breakpoint
ALTER TABLE "store_setup_skips" ADD CONSTRAINT "store_setup_skips_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_setup_skips" ADD CONSTRAINT "store_setup_skips_skipped_by_user_id_fk" FOREIGN KEY ("skipped_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Hand-written after `drizzle-kit generate` (0.8.9 spec §3, as 0030); everything above is as generated.
--   * Row-level security with the store_isolation policy; the store role may select, insert and delete (no update: a skip is inserted or removed).
GRANT SELECT, INSERT, DELETE ON "store_setup_skips" TO app_store_user;--> statement-breakpoint
ALTER TABLE "store_setup_skips" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "store_setup_skips" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));
