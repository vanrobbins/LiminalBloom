// Setup for the company-wide role database tests: a company with three stores (each with its five built-ins), the
// actors the actions would build, and a check that every copy still matches its definition. Remove with the
// helpers in test-companies.ts (`dropStores`, then `dropCompanies`, then `dropPeople`).

import { asc, eq, inArray } from "drizzle-orm";
import { expect } from "vitest";

import { db } from "@/db";
import { accessEvents, companyEvents, companyWideRoles, roleDefinitions } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";

import { assignCompanyRole, dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "./test-companies";
import type { WideRoleActor } from "./wide-roles-sql";

export type WideStore = { id: string; name: string; roles: Awaited<ReturnType<typeof makeCompanyStore>>["roles"] };

/** A company with `count` stores and its owner (Mara), a corporate admin and a regional manager. */
export async function makeWideCompany(label: string, count = 3) {
  const company = await makeCompany(label);
  const stores: WideStore[] = [];
  for (let i = 0; i < count; i++) {
    const s = await makeCompanyStore(company.id, null, `${label}-s${i}`);
    stores.push({ id: s.store, name: `Test store ${label}-s${i}`, roles: s.roles });
  }
  const admin = await makeBareAccount(`${label}-ca`);
  await assignCompanyRole(company.id, admin, "corporate_admin");
  const manager = await makeBareAccount(`${label}-rm`);
  await assignCompanyRole(company.id, manager, "regional_manager", await makeRegion(company.id, "North"));
  return {
    company,
    stores,
    owner: { userId: company.ownerId, name: "Mara", role: "owner" } as WideRoleActor,
    admin: { userId: admin, name: "Corey", role: "corporate_admin" } as WideRoleActor,
    manager: { userId: manager, name: "Reese", role: "regional_manager" } as WideRoleActor,
  };
}

export const teardownWide = async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
};

/** A store's roles as stored, in rank order. */
export const storeRoles = (storeId: string) => db.select().from(roleDefinitions).where(eq(roleDefinitions.storeId, storeId)).orderBy(asc(roleDefinitions.rank));
export const ladderNames = async (storeId: string) => (await storeRoles(storeId)).map((r) => r.name);
export const definitionsOf = (companyId: string) => db.select().from(companyWideRoles).where(eq(companyWideRoles.companyId, companyId)).orderBy(asc(companyWideRoles.rank));
export const storeEvents = (storeIds: string[]) => db.select().from(accessEvents).where(inArray(accessEvents.storeId, storeIds));
/** The company's event names as a sorted list: the table has no order guarantee, so callers compare a sorted list (repeats kept). */
export const companyLog = async (companyId: string) => (await db.select().from(companyEvents).where(eq(companyEvents.companyId, companyId))).map((e) => e.event).sort();

/** Every copy in the company's stores has its definition's name, permissions and two-factor rule, and each store has exactly one copy per definition. */
export async function expectCopiesMatch(companyId: string, stores: WideStore[]) {
  const defs = await definitionsOf(companyId);
  for (const s of stores) {
    const copies = (await storeRoles(s.id)).filter((r) => r.companyRoleId !== null);
    expect(copies.map((c) => c.companyRoleId).sort()).toEqual(defs.map((d) => d.id).sort());
    for (const c of copies) {
      const d = defs.find((x) => x.id === c.companyRoleId)!;
      expect({ name: c.name, switches: c.switches, requiresTwoFactor: c.requiresTwoFactor, builtin: c.builtin }).toEqual({ name: d.name, switches: d.switches, requiresTwoFactor: d.requiresTwoFactor, builtin: null });
    }
  }
}
