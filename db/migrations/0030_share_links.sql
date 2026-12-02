CREATE TABLE "planogram_share_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"planogram_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_by" text,
	"created_by_name" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"turned_off_at" timestamp with time zone,
	"turned_off_by_name" text,
	"last_opened_at" timestamp with time zone,
	"open_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planogram_share_links_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "planogram_share_links_expiry" CHECK ("planogram_share_links"."expires_at" > "planogram_share_links"."created_at" and "planogram_share_links"."expires_at" <= "planogram_share_links"."created_at" + interval '30 days 1 hour'),
	CONSTRAINT "planogram_share_links_turned_off" CHECK (("planogram_share_links"."turned_off_at" is null) = ("planogram_share_links"."turned_off_by_name" is null))
);
--> statement-breakpoint
ALTER TABLE "planogram_share_links" ADD CONSTRAINT "planogram_share_links_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planogram_share_links" ADD CONSTRAINT "planogram_share_links_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planogram_share_links" ADD CONSTRAINT "planogram_share_links_planogram_fk" FOREIGN KEY ("store_id","planogram_id") REFERENCES "public"."planograms"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planogram_share_links_store_planogram_idx" ON "planogram_share_links" USING btree ("store_id","planogram_id","expires_at");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "planogram_share_links" TO app_store_user;--> statement-breakpoint
ALTER TABLE "planogram_share_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "planogram_share_links" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));
