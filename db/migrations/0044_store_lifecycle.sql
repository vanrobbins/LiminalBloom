-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-written after `drizzle-kit generate` (0.8.10 spec 3, as 0021 / 0032); everything else is as generated:
--   * store_deletions is owner-only: row-level security with no policy and no grant to app_store_user.
--   * store_deletions_guard refuses DELETE and TRUNCATE, and UPDATE of anything but the cleanup columns; the one other
--     change that passes is the foreign key clearing deleted_by when that account is deleted (inside the FK's own trigger).
CREATE TYPE "public"."company_request_kind" AS ENUM('new', 'upgrade');--> statement-breakpoint
CREATE TABLE "store_deletions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"store_name" text NOT NULL,
	"store_slug" text NOT NULL,
	"company_id" text,
	"catalog_id" uuid,
	"rooms" text[] NOT NULL,
	"via" text NOT NULL,
	"deleted_by" text,
	"deleted_by_name" text NOT NULL,
	"reason" text,
	"counts" jsonb NOT NULL,
	"cleanup_done_at" timestamp with time zone,
	"cleanup_tries" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_deletions_via" CHECK ("store_deletions"."via" in ('store', 'company', 'admin')),
	CONSTRAINT "store_deletions_reason" CHECK (("store_deletions"."via" = 'admin') = ("store_deletions"."reason" is not null))
);
--> statement-breakpoint
ALTER TABLE "company_requests" ADD COLUMN "kind" "company_request_kind" DEFAULT 'new' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_requests" ADD COLUMN "store_id" text;--> statement-breakpoint
ALTER TABLE "company_requests" ADD COLUMN "store_name" text;--> statement-breakpoint
ALTER TABLE "store_deletions" ADD CONSTRAINT "store_deletions_deleted_by_user_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "store_deletions_cleanup_idx" ON "store_deletions" USING btree ("cleanup_done_at","created_at") WHERE "store_deletions"."cleanup_done_at" is null;--> statement-breakpoint
ALTER TABLE "company_requests" ADD CONSTRAINT "company_requests_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_requests_store_pending_unique" ON "company_requests" USING btree ("store_id") WHERE "company_requests"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "company_requests" ADD CONSTRAINT "company_requests_upgrade_store" CHECK (("company_requests"."kind" = 'upgrade') = ("company_requests"."store_name" is not null));
--> statement-breakpoint
CREATE FUNCTION store_deletions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' THEN
		IF (to_jsonb(NEW) - 'cleanup_done_at' - 'cleanup_tries') = (to_jsonb(OLD) - 'cleanup_done_at' - 'cleanup_tries') THEN
			RETURN NEW;
		END IF;
		IF pg_trigger_depth() > 1 AND OLD.deleted_by IS NOT NULL AND NEW.deleted_by IS NULL
			AND (to_jsonb(NEW) - 'deleted_by') = (to_jsonb(OLD) - 'deleted_by') THEN
			RETURN NEW;
		END IF;
	END IF;
	RAISE EXCEPTION 'store_deletions only takes cleanup updates (% refused)', TG_OP;
END;
$$;--> statement-breakpoint
CREATE TRIGGER store_deletions_guard_row BEFORE UPDATE OR DELETE ON "store_deletions" FOR EACH ROW EXECUTE FUNCTION store_deletions_guard();--> statement-breakpoint
CREATE TRIGGER store_deletions_guard_truncate BEFORE TRUNCATE ON "store_deletions" FOR EACH STATEMENT EXECUTE FUNCTION store_deletions_guard();--> statement-breakpoint
ALTER TABLE "store_deletions" ENABLE ROW LEVEL SECURITY;
