-- 0.7.3 shared catalog (spec specs/2026-11-30-0.7.3-shared-catalog-design.md §2). One transaction.
-- 1. New tables.
CREATE TABLE "catalogs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" text,
	"store_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalogs_company_id_unique" UNIQUE ("company_id"),
	CONSTRAINT "catalogs_store_id_unique" UNIQUE ("store_id"),
	CONSTRAINT "catalogs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE cascade,
	CONSTRAINT "catalogs_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "organization"("id") ON DELETE cascade,
	CONSTRAINT "catalogs_one_owner" CHECK (num_nonnulls("company_id", "store_id") = 1)
);--> statement-breakpoint
CREATE TABLE "store_catalogs" (
	"store_id" text PRIMARY KEY NOT NULL,
	"catalog_id" uuid NOT NULL,
	CONSTRAINT "store_catalogs_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "organization"("id") ON DELETE cascade,
	CONSTRAINT "store_catalogs_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "catalogs"("id") ON DELETE cascade,
	CONSTRAINT "store_catalogs_store_catalog_unique" UNIQUE ("store_id", "catalog_id")
);--> statement-breakpoint
CREATE INDEX "store_catalogs_catalog_idx" ON "store_catalogs" ("catalog_id");--> statement-breakpoint
-- 2. One catalog per company, one per standalone store; every store reads one.
INSERT INTO "catalogs" ("company_id") SELECT "id" FROM "companies";--> statement-breakpoint
INSERT INTO "catalogs" ("store_id") SELECT o."id" FROM "organization" o WHERE NOT EXISTS (SELECT 1 FROM "store_profiles" sp WHERE sp."store_id" = o."id");--> statement-breakpoint
INSERT INTO "store_catalogs" ("store_id", "catalog_id") SELECT sp."store_id", c."id" FROM "store_profiles" sp JOIN "catalogs" c ON c."company_id" = sp."company_id";--> statement-breakpoint
INSERT INTO "store_catalogs" ("store_id", "catalog_id") SELECT "store_id", "id" FROM "catalogs" WHERE "store_id" IS NOT NULL;--> statement-breakpoint
-- 3. catalog_id on the three catalog tables, filled by store.
ALTER TABLE "product_categories" ADD COLUMN "catalog_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "catalog_id" uuid;--> statement-breakpoint
ALTER TABLE "product_footprints" ADD COLUMN "catalog_id" uuid;--> statement-breakpoint
UPDATE "product_categories" t SET "catalog_id" = sc."catalog_id" FROM "store_catalogs" sc WHERE sc."store_id" = t."store_id";--> statement-breakpoint
UPDATE "products" t SET "catalog_id" = sc."catalog_id" FROM "store_catalogs" sc WHERE sc."store_id" = t."store_id";--> statement-breakpoint
UPDATE "product_footprints" t SET "catalog_id" = sc."catalog_id" FROM "store_catalogs" sc WHERE sc."store_id" = t."store_id";--> statement-breakpoint
-- 4. Guard (§2.7). C0 (11-30) found no collisions on dev or prod, so there is no merge; refuse rather than guess.
DO $$ BEGIN
	IF EXISTS (SELECT 1 FROM "products" WHERE "style_number" IS NOT NULL GROUP BY "catalog_id", lower(trim("style_number")) HAVING count(*) > 1) THEN
		RAISE EXCEPTION '0026: two products in one catalog share a style number; fix them before migrating';
	END IF;
	IF EXISTS (SELECT 1 FROM "product_categories" GROUP BY "catalog_id", lower(trim("name")) HAVING count(*) > 1) THEN
		RAISE EXCEPTION '0026: two categories in one catalog share a name; fix them before migrating';
	END IF;
END $$;--> statement-breakpoint
-- 6a. The policies name store_id, so they go before the columns do.
DROP POLICY "store_isolation" ON "products";--> statement-breakpoint
DROP POLICY "store_isolation" ON "product_categories";--> statement-breakpoint
DROP POLICY "store_isolation" ON "product_footprints";--> statement-breakpoint
ALTER TABLE "product_categories" ALTER COLUMN "catalog_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "catalog_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "product_footprints" ALTER COLUMN "catalog_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "catalogs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "catalogs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "product_footprints" ADD CONSTRAINT "product_footprints_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "catalogs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "product_categories_catalog_id_unique" ON "product_categories" ("catalog_id", "id");--> statement-breakpoint
CREATE UNIQUE INDEX "products_catalog_id_unique" ON "products" ("catalog_id", "id");--> statement-breakpoint
-- 5. Every existing product is carried by the store that made it, with its status. No assignments.
CREATE TABLE "store_products" (
	"store_id" text NOT NULL,
	"catalog_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"status" "product_status" DEFAULT 'in_stock' NOT NULL,
	"image_override" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_products_pkey" PRIMARY KEY ("store_id", "product_id"),
	CONSTRAINT "store_products_store_catalog_fk" FOREIGN KEY ("store_id", "catalog_id") REFERENCES "store_catalogs"("store_id", "catalog_id") ON DELETE cascade,
	CONSTRAINT "store_products_product_fk" FOREIGN KEY ("catalog_id", "product_id") REFERENCES "products"("catalog_id", "id") ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX "store_products_catalog_product_idx" ON "store_products" ("catalog_id", "product_id");--> statement-breakpoint
INSERT INTO "store_products" ("store_id", "catalog_id", "product_id", "status", "created_at", "updated_at")
	SELECT "store_id", "catalog_id", "id", "status", "created_at", "updated_at" FROM "products";--> statement-breakpoint
CREATE TABLE "catalog_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"catalog_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"group_kind" text NOT NULL,
	"group_id" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_assignments_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "catalogs"("id") ON DELETE cascade,
	CONSTRAINT "catalog_assignments_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE set null,
	CONSTRAINT "catalog_assignments_product_fk" FOREIGN KEY ("catalog_id", "product_id") REFERENCES "products"("catalog_id", "id") ON DELETE cascade,
	CONSTRAINT "catalog_assignments_group_kind" CHECK ("group_kind" IN ('all', 'region')),
	CONSTRAINT "catalog_assignments_group_id" CHECK (("group_kind" = 'all') = ("group_id" IS NULL))
);--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_assignments_unique" ON "catalog_assignments" ("product_id", "group_kind", coalesce("group_id", ''));--> statement-breakpoint
CREATE INDEX "catalog_assignments_group_idx" ON "catalog_assignments" ("catalog_id", "group_kind", "group_id");--> statement-breakpoint
-- 6b. Keys move from store_id to catalog_id; places point at carried rows, restrict.
ALTER TABLE "products" DROP CONSTRAINT "products_category_fk";--> statement-breakpoint
ALTER TABLE "product_footprints" DROP CONSTRAINT "product_footprints_product_fk";--> statement-breakpoint
ALTER TABLE "product_locations" DROP CONSTRAINT "product_locations_product_fk";--> statement-breakpoint
ALTER TABLE "planogram_placements" DROP CONSTRAINT "planogram_placements_product_fk";--> statement-breakpoint
ALTER TABLE "planogram_adjustment_changes" DROP CONSTRAINT "planogram_adjustment_changes_target_fk";--> statement-breakpoint
ALTER TABLE "planogram_adjustment_changes" DROP CONSTRAINT "planogram_adjustment_changes_replacement_fk";--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_fk" FOREIGN KEY ("catalog_id", "category_id") REFERENCES "product_categories"("catalog_id", "id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "product_footprints" ADD CONSTRAINT "product_footprints_product_fk" FOREIGN KEY ("catalog_id", "product_id") REFERENCES "products"("catalog_id", "id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "product_locations" ADD CONSTRAINT "product_locations_product_fk" FOREIGN KEY ("store_id", "product_id") REFERENCES "store_products"("store_id", "product_id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "planogram_placements" ADD CONSTRAINT "planogram_placements_product_fk" FOREIGN KEY ("store_id", "product_id") REFERENCES "store_products"("store_id", "product_id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "planogram_adjustment_changes" ADD CONSTRAINT "planogram_adjustment_changes_target_fk" FOREIGN KEY ("store_id", "target_product_id") REFERENCES "store_products"("store_id", "product_id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "planogram_adjustment_changes" ADD CONSTRAINT "planogram_adjustment_changes_replacement_fk" FOREIGN KEY ("store_id", "replacement_product_id") REFERENCES "store_products"("store_id", "product_id") ON DELETE restrict;--> statement-breakpoint
DROP INDEX "product_categories_name_unique";--> statement-breakpoint
DROP INDEX "products_style_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "product_categories_name_unique" ON "product_categories" ("catalog_id", lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "products_style_unique" ON "products" ("catalog_id", lower("style_number"));--> statement-breakpoint
CREATE INDEX "product_footprints_catalog_idx" ON "product_footprints" ("catalog_id");--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "product_categories" DROP COLUMN "store_id";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "store_id";--> statement-breakpoint
ALTER TABLE "product_footprints" DROP COLUMN "store_id";--> statement-breakpoint
-- 7. Policies and grants (§2.5). nullif: a setting left '' by an earlier transaction must deny, not error (C0).
CREATE POLICY "catalog_isolation" ON "products" TO app_store_user USING (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid) WITH CHECK (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "catalog_isolation" ON "product_categories" TO app_store_user USING (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid) WITH CHECK (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "catalog_isolation" ON "product_footprints" TO app_store_user USING (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid) WITH CHECK (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "catalogs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "store_catalogs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "store_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT ON "store_catalogs" TO app_store_user;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "store_products" TO app_store_user;--> statement-breakpoint
CREATE POLICY "store_read" ON "store_catalogs" FOR SELECT TO app_store_user USING (store_id = current_setting('app.store_id', true));--> statement-breakpoint
CREATE POLICY "store_isolation" ON "store_products" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));
