-- Migration 0024 (0.7.2a): in-app invitations. Additive: an invitee_id on invitation and
-- company_invitations (set null when the user goes), the 'declined' status, and account_settings.
-- The enum value is added bare and never used in this migration: Postgres refuses a new enum value
-- in the transaction that adds it. account_settings gets row-level security with no policy and no
-- grant, so app_store_user reads nothing (as 0021 and 0023).
ALTER TYPE "public"."company_invitation_status" ADD VALUE 'declined';--> statement-breakpoint
CREATE TABLE "account_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"in_app_invitations" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_invitations" ADD COLUMN "invitee_id" text;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "invitee_id" text;--> statement-breakpoint
ALTER TABLE "account_settings" ADD CONSTRAINT "account_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_invitations" ADD CONSTRAINT "company_invitations_invitee_id_user_id_fk" FOREIGN KEY ("invitee_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_invitee_id_user_id_fk" FOREIGN KEY ("invitee_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_invitations_invitee_idx" ON "company_invitations" USING btree ("invitee_id");--> statement-breakpoint
CREATE INDEX "invitation_inviteeId_idx" ON "invitation" USING btree ("invitee_id");
--> statement-breakpoint
ALTER TABLE "account_settings" ENABLE ROW LEVEL SECURITY;
