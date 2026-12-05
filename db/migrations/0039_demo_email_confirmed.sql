-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-written (0.8.4a, spec §9). Marks the seeded demo accounts confirmed, so invitations and shares trust them once email is on.
-- Only the demo domain Van owns (demo@ and demo.<role>@liminalbloom.app), and only accounts that are members of the demo store
-- (the store named "Liminal Bloom Demo" that also has the real demo@liminalbloom.app account as a member; the name alone is not unique):
-- a stranger who registered a demo.* address elsewhere stays unconfirmed. Idempotent: a second run matches no rows.
UPDATE "user" AS u SET "email_verified" = true
WHERE u."email_verified" = false
	AND u."email" ~ '^demo(\.[a-z-]+)?@liminalbloom\.app$'
	AND u."id" IN (
		SELECT m."user_id" FROM "member" AS m
		JOIN "organization" AS o ON o."id" = m."organization_id"
		WHERE o."name" = 'Liminal Bloom Demo'
			AND o."id" IN (
				SELECT m2."organization_id" FROM "member" AS m2
				JOIN "user" AS u2 ON u2."id" = m2."user_id"
				WHERE u2."email" = 'demo@liminalbloom.app'
			)
	);
