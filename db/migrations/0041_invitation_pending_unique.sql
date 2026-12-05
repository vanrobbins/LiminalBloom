-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-edited after `drizzle-kit generate` (0.8.4c A5): the index is as generated; the UPDATE before it is by hand.
-- A store may have one pending invitation per address. Where parallel invites already left several, the newest is kept
-- and the older ones are canceled, so the index can be built on a database that has such rows. Idempotent.
UPDATE "invitation" AS i SET "status" = 'canceled'
WHERE i."status" = 'pending'
	AND EXISTS (
		SELECT 1 FROM "invitation" AS n
		WHERE n."organization_id" = i."organization_id"
			AND lower(n."email") = lower(i."email")
			AND n."status" = 'pending'
			AND (n."created_at", n."id") > (i."created_at", i."id")
	);--> statement-breakpoint
CREATE UNIQUE INDEX "invitation_pending_unique" ON "invitation" USING btree ("organization_id",lower("email")) WHERE "invitation"."status" = 'pending';
