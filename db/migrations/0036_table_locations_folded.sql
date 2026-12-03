-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-written (0.7.9.5 D2, U6-02). 0035 folded placements and adjustment changes; the floor's product_locations rows keep a
-- presentation per face too, and a published table's rows stayed side-hung or face-out until its next publish. They become folded
-- now. Size, position and depth are kept (no unique index involves presentation). Idempotent. Each join keeps the store on both sides.
UPDATE "product_locations" AS l SET "presentation" = 'folded'
FROM "fixture_faces" AS ff
JOIN "fixtures" AS f ON f."id" = ff."fixture_id" AND f."store_id" = ff."store_id"
WHERE ff."id" = l."face_id" AND ff."store_id" = l."store_id"
	AND f."type" = 'table' AND l."presentation" <> 'folded';
