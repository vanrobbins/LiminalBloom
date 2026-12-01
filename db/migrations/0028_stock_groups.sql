-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-edited after `drizzle-kit generate` (as 0021). Tables, columns, enum, indexes, checks and
-- foreign keys are as generated, and so is the snapshot, except where listed. Changed or written
-- by hand, because drizzle-kit cannot express them and does not track them:
--   * store_profiles_volume_group_fk is ON DELETE SET NULL ("volume_group_id") and products_style_fk
--     is ON DELETE SET NULL ("style_id"): a bare SET NULL on the composite key would also null
--     company_id / catalog_id, which are NOT NULL. The column list needs PostgreSQL 15 or later.
--   * The size_id keys on stock_movements, stock_report_lines and stock_allocations are ON DELETE NO ACTION, and
--     DEFERRABLE INITIALLY DEFERRED (drizzle-kit does not track it): a size with stock history cannot be deleted.
--     Deferred, so deleting a whole product (whose cascades take the sizes and the movements by different
--     paths, in no fixed order) is checked at commit, when both are gone. store_size_stock.size_id cascades.
--   * stock_movements is insert-only: a trigger refuses UPDATE, DELETE and TRUNCATE (the owner
--     connection bypasses grants). Inside a foreign key's own trigger (pg_trigger_depth() > 1)
--     two things pass: a DELETE (the cascade from store_products, stock_reports, stock_allocations
--     or product_sizes) and clearing actor_id when the actor's account goes. A direct statement is refused.
--   * Row-level security: store_isolation (app.store_id) on stock_movements, stock_reports,
--     stock_report_lines and store_size_stock; catalog_isolation (app.catalog_id) on product_styles
--     and product_sizes; no policy and no grant on volume_groups and stock_allocations.
--   * Grants to app_store_user: SELECT, INSERT on the ledger and the log lines (UPDATE too on
--     stock_reports, for current -> replaced, and on store_size_stock); the catalog tables get what products has.
--   * Data step: the built-in Store Manager and Assistant Manager roles of every store get the new
--     stock.report switch. Custom roles and company-wide copies are untouched, as with any new switch.
-- No backfill: store_products.quantity is null everywhere (No log yet).
CREATE TYPE "public"."store_climate" AS ENUM('hot', 'cold', 'temperate');--> statement-breakpoint
CREATE TABLE "product_styles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"catalog_id" uuid NOT NULL,
	"name" text NOT NULL,
	"style_number" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_styles_name_length" CHECK (char_length("product_styles"."name") between 1 and 80)
);
--> statement-breakpoint
CREATE TABLE "volume_groups" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"company_id" text NOT NULL,
	"name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "volume_groups_company_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "volume_groups_name_length" CHECK (char_length("volume_groups"."name") between 1 and 40)
);
--> statement-breakpoint
CREATE TABLE "product_sizes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"catalog_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"label" text NOT NULL,
	"sku" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_sizes_label_length" CHECK (char_length("product_sizes"."label") between 1 and 20)
);
--> statement-breakpoint
CREATE TABLE "stock_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" text NOT NULL,
	"catalog_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"size_id" uuid,
	"target_kind" text NOT NULL,
	"target_id" text,
	"target_name" text NOT NULL,
	"quantity_per_store" integer,
	"by_volume" jsonb,
	"stores_reached" integer NOT NULL,
	"stores_skipped" integer NOT NULL,
	"request_id" uuid NOT NULL,
	"actor_id" text,
	"actor_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_allocations_request_unique" UNIQUE("request_id"),
	CONSTRAINT "stock_allocations_target_kind" CHECK ("stock_allocations"."target_kind" in ('store', 'all', 'region', 'volume', 'climate')),
	CONSTRAINT "stock_allocations_quantity_per_store" CHECK ("stock_allocations"."quantity_per_store" between 1 and 9999),
	CONSTRAINT "stock_allocations_one_amount" CHECK (num_nonnulls("stock_allocations"."quantity_per_store", "stock_allocations"."by_volume") = 1)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"product_id" uuid NOT NULL,
	"size_id" uuid,
	"kind" text NOT NULL,
	"delta" integer NOT NULL,
	"quantity_after" integer NOT NULL,
	"allocation_id" uuid,
	"report_id" uuid,
	"actor_id" text,
	"actor_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_kind" CHECK ("stock_movements"."kind" in ('report', 'allocation')),
	CONSTRAINT "stock_movements_quantity_after" CHECK ("stock_movements"."quantity_after" >= 0),
	CONSTRAINT "stock_movements_source" CHECK (("stock_movements"."kind" = 'report' and "stock_movements"."report_id" is not null and "stock_movements"."allocation_id" is null) or ("stock_movements"."kind" = 'allocation' and "stock_movements"."allocation_id" is not null and "stock_movements"."report_id" is null))
);
--> statement-breakpoint
CREATE TABLE "stock_report_lines" (
	"report_id" uuid NOT NULL,
	"store_id" text NOT NULL,
	"product_id" uuid NOT NULL,
	"size_id" uuid,
	"on_hand" integer,
	"sold" integer,
	CONSTRAINT "stock_report_lines_on_hand" CHECK ("stock_report_lines"."on_hand" between 0 and 99999),
	CONSTRAINT "stock_report_lines_sold" CHECK ("stock_report_lines"."sold" between 0 and 99999),
	CONSTRAINT "stock_report_lines_has_value" CHECK ("stock_report_lines"."on_hand" is not null or "stock_report_lines"."sold" is not null)
);
--> statement-breakpoint
CREATE TABLE "stock_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" text NOT NULL,
	"week_start" date NOT NULL,
	"state" text DEFAULT 'current' NOT NULL,
	"file_name" text NOT NULL,
	"columns" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"lines_applied" integer DEFAULT 0 NOT NULL,
	"lines_skipped" integer DEFAULT 0 NOT NULL,
	"submitted_by" text,
	"submitted_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_reports_store_id_unique" UNIQUE("store_id","id"),
	CONSTRAINT "stock_reports_state" CHECK ("stock_reports"."state" in ('current', 'replaced'))
);
--> statement-breakpoint
CREATE TABLE "store_size_stock" (
	"store_id" text NOT NULL,
	"product_id" uuid NOT NULL,
	"size_id" uuid NOT NULL,
	"quantity" integer,
	CONSTRAINT "store_size_stock_pkey" PRIMARY KEY("store_id","size_id"),
	CONSTRAINT "store_size_stock_quantity" CHECK ("store_size_stock"."quantity" between 0 and 99999)
);
--> statement-breakpoint
ALTER TABLE "catalog_assignments" DROP CONSTRAINT "catalog_assignments_group_kind";--> statement-breakpoint
ALTER TABLE "store_products" ADD COLUMN "quantity" integer;--> statement-breakpoint
ALTER TABLE "regions" ADD COLUMN "climate" "store_climate";--> statement-breakpoint
ALTER TABLE "store_profiles" ADD COLUMN "volume_group_id" text;--> statement-breakpoint
ALTER TABLE "store_profiles" ADD COLUMN "climate_override" "store_climate";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "style_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "colorway_position" integer;--> statement-breakpoint
ALTER TABLE "product_styles" ADD CONSTRAINT "product_styles_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "public"."catalogs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volume_groups" ADD CONSTRAINT "volume_groups_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sizes" ADD CONSTRAINT "product_sizes_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "public"."catalogs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sizes" ADD CONSTRAINT "product_sizes_product_fk" FOREIGN KEY ("catalog_id","product_id") REFERENCES "public"."products"("catalog_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_allocations" ADD CONSTRAINT "stock_allocations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_allocations" ADD CONSTRAINT "stock_allocations_size_id_product_sizes_id_fk" FOREIGN KEY ("size_id") REFERENCES "public"."product_sizes"("id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "stock_allocations" ADD CONSTRAINT "stock_allocations_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_allocations" ADD CONSTRAINT "stock_allocations_product_fk" FOREIGN KEY ("catalog_id","product_id") REFERENCES "public"."products"("catalog_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_size_id_product_sizes_id_fk" FOREIGN KEY ("size_id") REFERENCES "public"."product_sizes"("id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_allocation_id_stock_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."stock_allocations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_fk" FOREIGN KEY ("store_id","product_id") REFERENCES "public"."store_products"("store_id","product_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_report_fk" FOREIGN KEY ("store_id","report_id") REFERENCES "public"."stock_reports"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_report_lines" ADD CONSTRAINT "stock_report_lines_size_id_product_sizes_id_fk" FOREIGN KEY ("size_id") REFERENCES "public"."product_sizes"("id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "stock_report_lines" ADD CONSTRAINT "stock_report_lines_report_fk" FOREIGN KEY ("store_id","report_id") REFERENCES "public"."stock_reports"("store_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_report_lines" ADD CONSTRAINT "stock_report_lines_product_fk" FOREIGN KEY ("store_id","product_id") REFERENCES "public"."store_products"("store_id","product_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reports" ADD CONSTRAINT "stock_reports_store_id_organization_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reports" ADD CONSTRAINT "stock_reports_submitted_by_user_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_size_stock" ADD CONSTRAINT "store_size_stock_size_id_product_sizes_id_fk" FOREIGN KEY ("size_id") REFERENCES "public"."product_sizes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_size_stock" ADD CONSTRAINT "store_size_stock_product_fk" FOREIGN KEY ("store_id","product_id") REFERENCES "public"."store_products"("store_id","product_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_styles_catalog_id_unique" ON "product_styles" USING btree ("catalog_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_styles_number_unique" ON "product_styles" USING btree ("catalog_id",lower("style_number"));--> statement-breakpoint
CREATE UNIQUE INDEX "volume_groups_company_name_unique" ON "volume_groups" USING btree ("company_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "product_sizes_catalog_id_unique" ON "product_sizes" USING btree ("catalog_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_sizes_label_unique" ON "product_sizes" USING btree ("product_id",lower("label"));--> statement-breakpoint
CREATE UNIQUE INDEX "product_sizes_sku_unique" ON "product_sizes" USING btree ("catalog_id",lower("sku"));--> statement-breakpoint
CREATE INDEX "stock_allocations_company_idx" ON "stock_allocations" USING btree ("company_id","created_at");--> statement-breakpoint
CREATE INDEX "stock_movements_product_idx" ON "stock_movements" USING btree ("store_id","product_id","created_at" desc);--> statement-breakpoint
CREATE UNIQUE INDEX "stock_report_lines_unique" ON "stock_report_lines" USING btree ("report_id","product_id",coalesce("size_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE UNIQUE INDEX "stock_reports_current_unique" ON "stock_reports" USING btree ("store_id","week_start") WHERE "stock_reports"."state" = 'current';--> statement-breakpoint
CREATE INDEX "stock_reports_store_week_idx" ON "stock_reports" USING btree ("store_id","week_start" desc);--> statement-breakpoint
ALTER TABLE "store_profiles" ADD CONSTRAINT "store_profiles_volume_group_fk" FOREIGN KEY ("company_id","volume_group_id") REFERENCES "public"."volume_groups"("company_id","id") ON DELETE set null ("volume_group_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_style_fk" FOREIGN KEY ("catalog_id","style_id") REFERENCES "public"."product_styles"("catalog_id","id") ON DELETE set null ("style_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "products_style_idx" ON "products" USING btree ("style_id");--> statement-breakpoint
ALTER TABLE "catalog_assignments" ADD CONSTRAINT "catalog_assignments_climate_id" CHECK ("catalog_assignments"."group_kind" <> 'climate' or "catalog_assignments"."group_id" in ('hot', 'cold', 'temperate'));--> statement-breakpoint
ALTER TABLE "catalog_assignments" ADD CONSTRAINT "catalog_assignments_group_kind" CHECK ("catalog_assignments"."group_kind" in ('all', 'region', 'volume', 'climate'));--> statement-breakpoint
ALTER TABLE "store_products" ADD CONSTRAINT "store_products_quantity" CHECK ("store_products"."quantity" between 0 and 99999);

-- Hand-written: stock_movements is insert-only.
CREATE FUNCTION stock_movements_insert_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' THEN
		IF pg_trigger_depth() > 1 AND OLD.actor_id IS NOT NULL AND NEW.actor_id IS NULL
			AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
			RETURN NEW;
		END IF;
	ELSIF TG_OP = 'DELETE' THEN
		IF pg_trigger_depth() > 1 THEN
			RETURN OLD;
		END IF;
	END IF;
	RAISE EXCEPTION 'stock_movements is insert-only (% refused)', TG_OP;
END;
$$;--> statement-breakpoint
CREATE TRIGGER stock_movements_insert_only_row BEFORE UPDATE OR DELETE ON "stock_movements" FOR EACH ROW EXECUTE FUNCTION stock_movements_insert_only();--> statement-breakpoint
CREATE TRIGGER stock_movements_insert_only_truncate BEFORE TRUNCATE ON "stock_movements" FOR EACH STATEMENT EXECUTE FUNCTION stock_movements_insert_only();--> statement-breakpoint
-- Hand-written: row-level security and grants.
ALTER TABLE "volume_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_allocations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_report_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "store_size_stock" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_styles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_sizes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT ON "stock_movements", "stock_report_lines" TO app_store_user;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "stock_reports", "store_size_stock" TO app_store_user;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "product_styles", "product_sizes" TO app_store_user;--> statement-breakpoint
CREATE POLICY "store_isolation" ON "stock_movements" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
CREATE POLICY "store_isolation" ON "stock_reports" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
CREATE POLICY "store_isolation" ON "stock_report_lines" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
CREATE POLICY "store_isolation" ON "store_size_stock" TO app_store_user USING (store_id = current_setting('app.store_id', true)) WITH CHECK (store_id = current_setting('app.store_id', true));--> statement-breakpoint
CREATE POLICY "catalog_isolation" ON "product_styles" TO app_store_user USING (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid) WITH CHECK (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "catalog_isolation" ON "product_sizes" TO app_store_user USING (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid) WITH CHECK (catalog_id = nullif(current_setting('app.catalog_id', true), '')::uuid);--> statement-breakpoint
-- Hand-written: the new stock.report switch for the built-in Store Manager and Assistant Manager of every store.
UPDATE "role_definitions" SET "switches" = array_append("switches", 'stock.report') WHERE "builtin" IN ('store_manager', 'assistant_manager') AND NOT ('stock.report' = ANY("switches"));
