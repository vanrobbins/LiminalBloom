-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-written (0.7.8 review L3, as 0032). 0032 refused UPDATE and TRUNCATE on key_events, so a direct DELETE on the owner
-- connection still went through. This adds a BEFORE DELETE trigger that lets a row go only when its store is already gone:
-- the store's delete cascades to key_events inside the foreign key's own trigger (pg_trigger_depth() > 1), and the store row
-- is already deleted by then. A direct DELETE while the store exists is refused. The UPDATE and TRUNCATE rules are unchanged.
CREATE OR REPLACE FUNCTION key_events_insert_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1 AND OLD.actor_id IS NOT NULL AND NEW.actor_id IS NULL
		AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
		RETURN NEW;
	END IF;
	IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 AND NOT EXISTS (SELECT 1 FROM "public"."organization" WHERE "id" = OLD.store_id) THEN
		RETURN OLD;
	END IF;
	RAISE EXCEPTION 'key_events is insert-only (% refused)', TG_OP;
END;
$$;--> statement-breakpoint
CREATE TRIGGER key_events_insert_only_delete BEFORE DELETE ON "key_events" FOR EACH ROW EXECUTE FUNCTION key_events_insert_only();
