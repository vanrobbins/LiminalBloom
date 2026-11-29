// A new company store opens with a copy of every company-wide role at its company rank (0.7.1d, spec 3.2),
// and adding it bumps the company's updated_at, not its version (the company-wide writes pin that stamp).

import { randomUUID } from "node:crypto";

import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { companies, companyWideRoles, roleDefinitions } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { auth } from "@/lib/auth";
import { dropStores } from "@/lib/products/test-stores";

import { addCompanyStore, type AddStoreActor } from "./store-add";
import { dropCompanies, makeBareAccount, makeCompany } from "./test-companies";

const madeStores: string[] = [];

afterAll(async () => {
  if (madeStores.length) await db.delete(organization).where(inArray(organization.id, madeStores));
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const createFor = (userId: string) => async (name: string, slug: string) => {
  const store = await auth.api.createOrganization({ body: { name, slug: `${slug}-${randomUUID().slice(0, 6)}`, userId, keepCurrentActiveOrganization: true } });
  if (store) madeStores.push(store.id);
  return store;
};

describe("addCompanyStore and company-wide roles", { timeout: 60_000 }, () => {
  it("opens with a copy of each definition in rank order, and bumps updated_at but not version", async () => {
    const owner = await makeBareAccount("sac-copies");
    const company = await makeCompany("sac-copies", owner);
    const defs = await db
      .insert(companyWideRoles)
      .values([
        { companyId: company.id, name: "Lead", rank: 250, switches: ["view", "products.stock"], requiresTwoFactor: true },
        { companyId: company.id, name: "Educator", rank: 350, switches: ["view"] },
      ])
      .returning();
    const [before] = await db.select({ v: companies.version, u: companies.updatedAt }).from(companies).where(eq(companies.id, company.id));
    const actor: AddStoreActor = { userId: owner, name: "Ana", companyId: company.id };
    const out = await addCompanyStore({ name: "Copy Store", timezone: "America/Chicago", regionId: null }, actor, createFor(owner));
    if (out.status !== "added") throw new Error(out.status);

    const copies = await db
      .select()
      .from(roleDefinitions)
      .where(and(eq(roleDefinitions.storeId, out.storeId), isNotNull(roleDefinitions.companyRoleId)))
      .orderBy(asc(roleDefinitions.rank));
    expect(copies.map((c) => [c.name, c.rank, c.switches, c.requiresTwoFactor, c.companyRoleId])).toEqual([
      ["Lead", 250, ["view", "products.stock"], true, defs.find((d) => d.name === "Lead")!.id],
      ["Educator", 350, ["view"], false, defs.find((d) => d.name === "Educator")!.id],
    ]);
    const [after] = await db.select({ v: companies.version, u: companies.updatedAt }).from(companies).where(eq(companies.id, company.id));
    expect(after.v).toBe(before.v);
    expect(after.u.getTime()).toBeGreaterThan(before.u.getTime());
  });
});
