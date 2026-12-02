-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-edited after `drizzle-kit generate` (0.7.8 spec §3, as 0029/0030). The unique index, the unique version and the
-- retired check are as generated, and so is the snapshot. Written by hand, because drizzle-kit cannot express them:
--   * key_events is insert-only: a trigger refuses UPDATE and TRUNCATE (the owner connection bypasses grants, so grants
--     alone cannot do it). Row DELETE is left to the foreign key: a store's log must go with the store (outline 8.1 item 5),
--     and that cascade is a DELETE. The one UPDATE let through is the foreign key clearing actor_id when the actor's
--     account is deleted (pg_trigger_depth() > 1 means it runs inside the foreign key's own trigger, as in 0020), which
--     changes nothing else.
--   * Row-level security on store_keys and key_events with no policy and no grant to app_store_user: the store role reads
--     nothing there (fail closed). Every key read and write already uses the owner connection (lib/store-keys.ts).
CREATE UNIQUE INDEX "store_keys_one_active" ON "store_keys" USING btree ("store_id") WHERE "store_keys"."status" = 'active';--> statement-breakpoint
ALTER TABLE "store_keys" ADD CONSTRAINT "store_keys_store_version_unique" UNIQUE("store_id","version");--> statement-breakpoint
ALTER TABLE "store_keys" ADD CONSTRAINT "store_keys_retired_at" CHECK (("store_keys"."status" = 'retired') = ("store_keys"."retired_at" is not null));--> statement-breakpoint
CREATE FUNCTION key_events_insert_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1 AND OLD.actor_id IS NOT NULL AND NEW.actor_id IS NULL
		AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
		RETURN NEW;
	END IF;
	RAISE EXCEPTION 'key_events is insert-only (% refused)', TG_OP;
END;
$$;--> statement-breakpoint
CREATE TRIGGER key_events_insert_only_row BEFORE UPDATE ON "key_events" FOR EACH ROW EXECUTE FUNCTION key_events_insert_only();--> statement-breakpoint
CREATE TRIGGER key_events_insert_only_truncate BEFORE TRUNCATE ON "key_events" FOR EACH STATEMENT EXECUTE FUNCTION key_events_insert_only();--> statement-breakpoint
ALTER TABLE "store_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "key_events" ENABLE ROW LEVEL SECURITY;
