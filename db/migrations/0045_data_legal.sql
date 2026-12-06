ALTER TABLE "user" ADD COLUMN "terms_version" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "terms_accepted_at" timestamp;--> statement-breakpoint
CREATE INDEX "access_events_created_idx" ON "access_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ai_requests_started_idx" ON "ai_requests" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "company_events_created_idx" ON "company_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "company_invitations_expires_idx" ON "company_invitations" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "invitation_expires_idx" ON "invitation" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "session_expires_idx" ON "session" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "verification_expires_idx" ON "verification" USING btree ("expires_at");--> statement-breakpoint
-- Hand-written (0.8.10.5 plan D1, as 0044). The retention cron (lib/retention/run.ts) is the only code that may delete from
-- these insert-only tables, and only with the transaction-local setting `liminal.retention = on` (set_config(..., true))
-- and for a row past its age: events 24 months, store_deletions 24 months and cleaned. Without the setting, or with a
-- young row, the old refusal stands. Every earlier rule (actor_id going null, cascades from a deleted company or store,
-- cleanup updates, TRUNCATE refused) is unchanged.
CREATE OR REPLACE FUNCTION platform_events_insert_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1 AND OLD.actor_id IS NOT NULL AND NEW.actor_id IS NULL
		AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
		RETURN NEW;
	END IF;
	IF TG_OP = 'DELETE' AND current_setting('liminal.retention', true) = 'on' AND OLD.created_at < now() - interval '24 months' THEN
		RETURN OLD;
	END IF;
	RAISE EXCEPTION 'platform_events is insert-only (% refused)', TG_OP;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION company_events_insert_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' THEN
		IF pg_trigger_depth() > 1 AND OLD.actor_id IS NOT NULL AND NEW.actor_id IS NULL
			AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
			RETURN NEW;
		END IF;
	ELSIF TG_OP = 'DELETE' THEN
		IF pg_trigger_depth() > 1 AND NOT EXISTS (SELECT 1 FROM companies WHERE id = OLD.company_id) THEN
			RETURN OLD;
		END IF;
		IF current_setting('liminal.retention', true) = 'on' AND OLD.created_at < now() - interval '24 months' THEN
			RETURN OLD;
		END IF;
	END IF;
	RAISE EXCEPTION 'company_events is insert-only (% refused)', TG_OP;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION key_events_insert_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1 AND OLD.actor_id IS NOT NULL AND NEW.actor_id IS NULL
		AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
		RETURN NEW;
	END IF;
	IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 AND NOT EXISTS (SELECT 1 FROM "public"."organization" WHERE "id" = OLD.store_id) THEN
		RETURN OLD;
	END IF;
	IF TG_OP = 'DELETE' AND current_setting('liminal.retention', true) = 'on' AND OLD.created_at < now() - interval '24 months' THEN
		RETURN OLD;
	END IF;
	RAISE EXCEPTION 'key_events is insert-only (% refused)', TG_OP;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION store_deletions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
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
	IF TG_OP = 'DELETE' AND current_setting('liminal.retention', true) = 'on'
		AND OLD.cleanup_done_at IS NOT NULL AND OLD.created_at < now() - interval '24 months' THEN
		RETURN OLD;
	END IF;
	RAISE EXCEPTION 'store_deletions only takes cleanup updates (% refused)', TG_OP;
END;
$$;
