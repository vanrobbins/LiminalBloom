// Migration 0023 against the dev database: company-wide roles and the copies a store holds.
// What is tested is Postgres refusing rows, so a mock would only test the mock.

import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { companyWideRoles, roleDefinitions } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const wide = (companyId: string, over: Partial<typeof companyWideRoles.$inferInsert> = {}) =>
  ({ companyId, name: `Role ${randomUUID().slice(0, 6)}`, rank: 150, switches: ["products.view"], ...over }) as typeof companyWideRoles.$inferInsert;

const copy = (storeId: string, role: { id: string; name: string; rank: number }, over: Partial<typeof roleDefinitions.$inferInsert> = {}) =>
  ({ storeId, companyRoleId: role.id, name: role.name, rank: role.rank, switches: ["products.view"], ...over }) as typeof roleDefinitions.$inferInsert;

const add = async (companyId: string, over: Partial<typeof companyWideRoles.$inferInsert> = {}) =>
  (await db.insert(companyWideRoles).values(wide(companyId, over)).returning())[0];

/** Postgres reports a refused row with the constraint's name in the error or its cause. */
const refusedBy = async (constraint: string, run: () => Promise<unknown>) => {
  const error = await run().then(
    () => null,
    (e: unknown) => e as { message?: string; cause?: { message?: string; constraint?: string } },
  );
  expect(error, `expected ${constraint} to refuse the row`).not.toBeNull();
  expect(`${error?.message} ${error?.cause?.message} ${error?.cause?.constraint}`).toContain(constraint);
};

describe("company_wide_roles", () => {
  it("refuses a rank of 100 or less and a name outside 1 to 40 characters", async () => {
    const { id } = await makeCompany("cwr-rank");
    await add(id, { rank: 101 });
    await refusedBy("company_wide_roles_rank_below", () => add(id, { rank: 100 }));
    await refusedBy("company_wide_roles_rank_below", () => add(id, { rank: 50 }));
    await refusedBy("company_wide_roles_name_length", () => add(id, { name: "", rank: 160 }));
    await refusedBy("company_wide_roles_name_length", () => add(id, { name: "x".repeat(41), rank: 160 }));
  });

  it("refuses a duplicate rank in a company, but lets one statement rotate ranks", async () => {
    const { id } = await makeCompany("cwr-rot");
    const other = await makeCompany("cwr-rot-other");
    const [a, b, c] = [await add(id, { rank: 150 }), await add(id, { rank: 250 }), await add(id, { rank: 350 })];
    await add(other.id, { rank: 150 });
    await refusedBy("company_wide_roles_rank_unique", () => add(id, { rank: 250 }));
    await db.execute(sql`update company_wide_roles set rank = case id when ${a.id} then 250 when ${b.id} then 350 else 150 end where company_id = ${id}`);
    const rows = await db.select().from(companyWideRoles).where(eq(companyWideRoles.companyId, id));
    expect(Object.fromEntries(rows.map((r) => [r.id, r.rank]))).toEqual({ [a.id]: 250, [b.id]: 350, [c.id]: 150 });
  });

  it("keeps a name unique within a company, ignoring case, but not across companies", async () => {
    const { id } = await makeCompany("cwr-name");
    const other = await makeCompany("cwr-name-other");
    await add(id, { name: "Educator", rank: 150 });
    await refusedBy("company_wide_roles_name_unique", () => add(id, { name: "EDUCATOR", rank: 250 }));
    await add(other.id, { name: "educator", rank: 150 });
  });

  it("is deleted with its company", async () => {
    const { id } = await makeCompany("cwr-cascade");
    const role = await add(id);
    await db.execute(sql`delete from companies where id = ${id}`);
    expect(await db.select().from(companyWideRoles).where(eq(companyWideRoles.id, role.id))).toHaveLength(0);
  });

  it("keeps app_store_user out: no grant, so it reads nothing", async () => {
    const { id } = await makeCompany("cwr-rls");
    const store = await makeCompanyStore(id, null, "cwr-rls-store");
    expect(await dbRefusal(withStore(store.store, [db.select().from(companyWideRoles)]))).toMatch(/permission denied for table company_wide_roles/);
    const result = await db.execute(sql`select relrowsecurity as on from pg_class where relname = 'company_wide_roles'`);
    expect((result.rows as { on: boolean }[])[0].on).toBe(true);
  });
});

describe("role copies", () => {
  it("allows one copy of a role per store, in as many stores as the company has", async () => {
    const { id } = await makeCompany("cwr-copy");
    const s1 = await makeCompanyStore(id, null, "cwr-copy-1");
    const s2 = await makeCompanyStore(id, null, "cwr-copy-2");
    const role = await add(id);
    await db.insert(roleDefinitions).values([copy(s1.store, role), copy(s2.store, role)]);
    await refusedBy("role_definitions_company_role_unique", () => db.insert(roleDefinitions).values(copy(s1.store, role, { name: "Other", rank: 160 })));
  });

  it("refuses a copy that is also a built-in", async () => {
    const { id } = await makeCompany("cwr-builtin");
    const store = await makeCompanyStore(id, null, "cwr-builtin-store");
    const role = await add(id);
    await refusedBy("role_definitions_company_or_builtin", () => db.insert(roleDefinitions).values(copy(store.store, role, { builtin: "vm_worker", name: "VMW", rank: 160 })));
  });

  it("cannot lose its definition alone, but can with its copies in one statement", async () => {
    const { id } = await makeCompany("cwr-del");
    const s1 = await makeCompanyStore(id, null, "cwr-del-1");
    const s2 = await makeCompanyStore(id, null, "cwr-del-2");
    const role = await add(id);
    await db.insert(roleDefinitions).values([copy(s1.store, role), copy(s2.store, role)]);
    await expect(db.delete(companyWideRoles).where(eq(companyWideRoles.id, role.id))).rejects.toThrow();
    await db.execute(sql`with gone as (delete from role_definitions where company_role_id = ${role.id}) delete from company_wide_roles where id = ${role.id}`);
    expect(await db.select().from(companyWideRoles).where(eq(companyWideRoles.id, role.id))).toHaveLength(0);
    expect(await db.select().from(roleDefinitions).where(eq(roleDefinitions.companyRoleId, role.id))).toHaveLength(0);
  });
});
