-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-written (0.7.9.5 D2, Van 12-02, with the rule in D1: tables hold folded product only). A placement or an adjustment
-- change hung or face-out on a table becomes folded. Size, position and depth are kept, so the layering and the unique
-- index on adjustment changes are untouched. Idempotent: a second run matches no rows. Each join keeps the store on both sides.
UPDATE "planogram_placements" AS p SET "presentation" = 'folded'
FROM "fixture_faces" AS ff
JOIN "fixtures" AS f ON f."id" = ff."fixture_id" AND f."store_id" = ff."store_id"
WHERE ff."id" = p."face_id" AND ff."store_id" = p."store_id"
	AND f."type" = 'table' AND p."presentation" <> 'folded';--> statement-breakpoint
UPDATE "planogram_adjustment_changes" AS c SET "presentation" = 'folded'
FROM "fixture_faces" AS ff
JOIN "fixtures" AS f ON f."id" = ff."fixture_id" AND f."store_id" = ff."store_id"
WHERE ff."id" = c."face_id" AND ff."store_id" = c."store_id"
	AND f."type" = 'table' AND c."presentation" <> 'folded';
