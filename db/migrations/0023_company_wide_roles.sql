-- Migration 0023 (0.7.1d): company-wide roles and the copies a store holds. Hand-written: the rank
-- constraint is DEFERRABLE INITIALLY IMMEDIATE (as 0018 did for role_definitions), and row-level
-- security with no policy and no grant, so app_store_user reads nothing (as 0021).
CREATE TABLE "company_wide_roles" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"company_id" text NOT NULL,
	"name" text NOT NULL,
	"rank" integer NOT NULL,
	"switches" text[] NOT NULL,
	"requires_two_factor" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_wide_roles_rank_unique" UNIQUE("company_id","rank") DEFERRABLE INITIALLY IMMEDIATE,
	CONSTRAINT "company_wide_roles_rank_below" CHECK ("company_wide_roles"."rank" > 100),
	CONSTRAINT "company_wide_roles_name_length" CHECK (char_length("company_wide_roles"."name") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "role_definitions" ADD COLUMN "company_role_id" text;--> statement-breakpoint
ALTER TABLE "company_wide_roles" ADD CONSTRAINT "company_wide_roles_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_wide_roles_name_unique" ON "company_wide_roles" USING btree ("company_id",lower("name"));--> statement-breakpoint
ALTER TABLE "role_definitions" ADD CONSTRAINT "role_definitions_company_role_id_company_wide_roles_id_fk" FOREIGN KEY ("company_role_id") REFERENCES "public"."company_wide_roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_definitions" ADD CONSTRAINT "role_definitions_company_role_unique" UNIQUE("store_id","company_role_id");--> statement-breakpoint
ALTER TABLE "role_definitions" ADD CONSTRAINT "role_definitions_company_or_builtin" CHECK ("role_definitions"."company_role_id" is null or "role_definitions"."builtin" is null);
--> statement-breakpoint
ALTER TABLE "company_wide_roles" ENABLE ROW LEVEL SECURITY;
