// Which database and Blob store the seed writes to, and the demo store in it
// (spec §6.1–6.2). Production is chosen only by `--prod`, and only by swapping
// in the PRODUCTION_ values before anything connects.

import { ACCEPT_TERMS } from "@liminal-bloom/auth/terms";
import { and, eq, isNull, sql } from "drizzle-orm";

import { requiredEnv } from "@/lib/env";

export const DEMO_EMAIL = "demo@liminalbloom.app";
export const DEMO_STORE = "Liminal Bloom Demo";
const DEMO_SLUG = "liminal-bloom-demo";

/** Must run before @/db is imported: the connection is made at import time. */
export function switchToProduction(): void {
  process.env.DATABASE_URL = requiredEnv("PRODUCTION_DATABASE_URL");
  delete process.env.DATABASE_URL_POOLED;
  process.env.BLOB_READ_WRITE_TOKEN = requiredEnv("PRODUCTION_BLOB_READ_WRITE_TOKEN");
}

export async function findDemoStore(): Promise<{ storeId: string; productCount: number } | null> {
  const { db } = await import("@/db");
  const { member, organization, user } = await import("@/db/auth-schema");
  const { roleDefinitions, storeProducts } = await import("@/db/schema");
  // Production's store is made on the live site, whose slug may be suffixed, so
  // the slug is no test; the demo account must hold the Store Manager role there.
  const rows = await db
    .select({ storeId: organization.id })
    .from(organization)
    .innerJoin(member, eq(member.organizationId, organization.id))
    .innerJoin(user, eq(user.id, member.userId))
    .innerJoin(roleDefinitions, and(eq(roleDefinitions.storeId, member.organizationId), eq(roleDefinitions.id, member.roleId)))
    .where(and(eq(organization.name, DEMO_STORE), eq(user.email, DEMO_EMAIL), eq(roleDefinitions.builtin, "store_manager")));
  const storeId = rows[0]?.storeId;
  if (!storeId) return null;
  const [count] = await db.select({ n: sql<number>`count(*)::int` }).from(storeProducts).where(eq(storeProducts.storeId, storeId));
  return { storeId, productCount: count.n };
}

/**
 * The demo accounts share one password, so no store role here may require two-factor (company-wide copies keep their company's rule): the first person in would
 * bind their phone and lock out everyone else. The creation hook turns it on for manager roles, so the seed turns it off.
 */
export async function turnOffDemoTwoFactor(storeId: string): Promise<void> {
  const { db } = await import("@/db");
  const { roleDefinitions } = await import("@/db/schema");
  await db.update(roleDefinitions).set({ requiresTwoFactor: false }).where(and(eq(roleDefinitions.storeId, storeId), isNull(roleDefinitions.companyRoleId)));
}

/** Dev only: production's account and store are made on the live site (spec §6.2). */
export async function createDemoStore(): Promise<string> {
  const { auth } = await import("@/lib/auth");
  const { db } = await import("@/db");
  const { user } = await import("@/db/auth-schema");
  let [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, DEMO_EMAIL));
  if (!existing) {
    const created = await auth.api.signUpEmail({ body: { email: DEMO_EMAIL, password: requiredEnv("DEMO_PASSWORD"), name: "Demo VM Lead", ...ACCEPT_TERMS } });
    existing = { id: created.user.id };
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, existing.id));
  }
  // The organization hook gives the store its encryption key, as for any new store.
  const store = await auth.api.createOrganization({ body: { name: DEMO_STORE, slug: DEMO_SLUG, userId: existing.id } });
  if (!store) throw new Error("Better Auth did not create the demo store.");
  return store.id;
}
