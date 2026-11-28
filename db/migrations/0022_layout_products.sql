-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-edited after `drizzle-kit generate` (DECISIONS 11-22/11-23, "0.7.1c"). Tables, columns, indexes and
-- checks are as generated, and so is the snapshot, apart from the category column names (below). Changed or
-- written by hand, because drizzle-kit cannot express them:
--   * Backfills the generated SQL lacks, in order: fixtures.height by type before its checks;
--     frame_runs.name from the run's anchor rack (run_index = 0) before NOT NULL; fixtures.name
--     dropped to nullable, then a run rack's name cleared where it equals its run's, before the check.
--   * `presentation`: no RENAME VALUE / ADD VALUE (a new value can't be used in drizzle's one
--     transaction). A new enum type is created, the four columns move to it with 'hung' mapped to
--     'side_hung', the old type is dropped and the new one renamed (proved in C0). Then every
--     side-hung placement or location that overlaps another on its face becomes face-out, each in
--     one statement so the first row updated cannot change the second's result.
--   * product_categories: hung_columns/hung_rows are RENAMED (generated as drop/add, which would lose
--     data); the snapshot was edited to match, since drizzle-kit's rename prompt needs a terminal.
--   * products.search_text: SET EXPRESSION (PostgreSQL 17+) instead of drop and re-add. The rewrite
--     rebuilds products_search_trgm.
-- Fixture heights: wall bay 84 in, rack 54 in, frame rack 60 in (the FIXTURE_RULES defaults).
ALTER TABLE "fixtures" ADD COLUMN "height" integer;--> statement-breakpoint
UPDATE "fixtures" SET "height" = CASE "type"::text WHEN 'wall_bay' THEN 84 WHEN 'rack' THEN 54 WHEN 'frame_rack' THEN 60 END WHERE "type"::text IN ('wall_bay', 'rack', 'frame_rack');--> statement-breakpoint
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_height_range" CHECK ("fixtures"."height" between 6 and 144);--> statement-breakpoint
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_height_required" CHECK ("fixtures"."type"::text not in ('rack', 'frame_rack', 'wall_bay') or "fixtures"."height" is not null);--> statement-breakpoint
ALTER TABLE "frame_runs" ADD COLUMN "name" text;--> statement-breakpoint
UPDATE "frame_runs" r SET "name" = COALESCE((SELECT NULLIF(left(btrim(f."name"), 60), '') FROM "fixtures" f WHERE f."run_id" = r."id" AND f."store_id" = r."store_id" AND f."run_index" = 0), 'Run');--> statement-breakpoint
ALTER TABLE "frame_runs" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "frame_runs" ADD CONSTRAINT "frame_runs_name_length" CHECK (char_length(btrim("frame_runs"."name")) between 1 and 60);--> statement-breakpoint
ALTER TABLE "fixtures" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
UPDATE "fixtures" f SET "name" = NULL FROM "frame_runs" r WHERE f."run_id" = r."id" AND f."store_id" = r."store_id" AND f."name" = r."name";--> statement-breakpoint
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_name_in_run" CHECK ("fixtures"."name" is not null or "fixtures"."run_id" is not null);--> statement-breakpoint
CREATE TYPE "public"."presentation_v2" AS ENUM('side_hung', 'face_out', 'folded');--> statement-breakpoint
ALTER TABLE "product_footprints" ALTER COLUMN "presentation" SET DATA TYPE "public"."presentation_v2" USING (CASE "presentation"::text WHEN 'hung' THEN 'side_hung' ELSE "presentation"::text END)::"public"."presentation_v2";--> statement-breakpoint
ALTER TABLE "product_locations" ALTER COLUMN "presentation" SET DATA TYPE "public"."presentation_v2" USING (CASE "presentation"::text WHEN 'hung' THEN 'side_hung' ELSE "presentation"::text END)::"public"."presentation_v2";--> statement-breakpoint
ALTER TABLE "planogram_placements" ALTER COLUMN "presentation" SET DATA TYPE "public"."presentation_v2" USING (CASE "presentation"::text WHEN 'hung' THEN 'side_hung' ELSE "presentation"::text END)::"public"."presentation_v2";--> statement-breakpoint
ALTER TABLE "planogram_adjustment_changes" ALTER COLUMN "presentation" SET DATA TYPE "public"."presentation_v2" USING (CASE "presentation"::text WHEN 'hung' THEN 'side_hung' ELSE "presentation"::text END)::"public"."presentation_v2";--> statement-breakpoint
DROP TYPE "public"."presentation";--> statement-breakpoint
ALTER TYPE "public"."presentation_v2" RENAME TO "presentation";--> statement-breakpoint
-- Only face-out may overlap (spec §5.1). db/layout-0022.db.test.ts finds the next two statements by their "overlap:" comments.
-- overlap: placements
UPDATE "planogram_placements" a SET "presentation" = 'face_out' WHERE a."presentation" = 'side_hung' AND EXISTS (SELECT 1 FROM "planogram_placements" b WHERE b."store_id" = a."store_id" AND b."face_id" = a."face_id" AND b."id" <> a."id" AND b."presentation" = 'side_hung' AND a."col" < b."col" + b."col_span" AND b."col" < a."col" + a."col_span" AND a."row" < b."row" + b."row_span" AND b."row" < a."row" + a."row_span");--> statement-breakpoint
-- overlap: locations
UPDATE "product_locations" a SET "presentation" = 'face_out' WHERE a."presentation" = 'side_hung' AND a."face_id" IS NOT NULL AND EXISTS (SELECT 1 FROM "product_locations" b WHERE b."store_id" = a."store_id" AND b."face_id" = a."face_id" AND b."id" <> a."id" AND b."presentation" = 'side_hung' AND a."col" < b."col" + b."col_span" AND b."col" < a."col" + a."col_span" AND a."row" < b."row" + b."row_span" AND b."row" < a."row" + a."row_span");--> statement-breakpoint
ALTER TABLE "product_categories" DROP CONSTRAINT "product_categories_ranges";--> statement-breakpoint
ALTER TABLE "product_categories" RENAME COLUMN "hung_columns" TO "side_hung_columns";--> statement-breakpoint
ALTER TABLE "product_categories" RENAME COLUMN "hung_rows" TO "side_hung_rows";--> statement-breakpoint
ALTER TABLE "product_categories" ADD COLUMN "face_out_columns" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "product_categories" ADD COLUMN "face_out_rows" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_ranges" CHECK ("product_categories"."side_hung_columns" between 1 and 48 and "product_categories"."side_hung_rows" between 1 and 24 and "product_categories"."face_out_columns" between 1 and 48 and "product_categories"."face_out_rows" between 1 and 24 and "product_categories"."folded_columns" between 1 and 48 and "product_categories"."folded_rows" between 1 and 24);--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "style_number" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "brand" text;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_brand_length" CHECK ("products"."brand" is null or char_length(btrim("products"."brand")) between 1 and 60);--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "search_text" SET EXPRESSION AS (lower(name || ' ' || coalesce(brand, '') || ' ' || coalesce(style_number, '') || ' ' || color));
