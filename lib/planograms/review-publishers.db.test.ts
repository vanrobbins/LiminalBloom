// storeHasPublisher against the dev database (0.7.5 spec §4.1): a standalone store has a publisher only when a member's
// role holds planograms.publish; a company store always has one (its Owner), unless the company is suspended.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { companies } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { storeHasPublisher } from "./review-publishers";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

describe("storeHasPublisher", { timeout: 30_000 }, () => {
  it("is false for a standalone store with no one who can publish", async () => {
    const { store, roles } = await makeStoreWithRoles("pub-none");
    expect(await storeHasPublisher(store)).toBe(false);
    await makePerson(store, roles.vm_worker);
    await makePerson(store, null);
    expect(await storeHasPublisher(store)).toBe(false);
  });

  it("is true once a member holds a role with planograms.publish, and not for another store's member", async () => {
    const mine = await makeStoreWithRoles("pub-mine");
    const other = await makeStoreWithRoles("pub-other");
    await makePerson(other.store, other.roles.vm_manager);
    expect(await storeHasPublisher(mine.store)).toBe(false);
    await makePerson(mine.store, mine.roles.vm_manager);
    expect(await storeHasPublisher(mine.store)).toBe(true);
  });

  it("is true for a company store, and false when the company is suspended", async () => {
    const company = await makeCompany("pub-co");
    const { store } = await makeCompanyStore(company.id, null, "pub-co-store");
    expect(await storeHasPublisher(store)).toBe(true);
    await db.update(companies).set({ suspendedAt: new Date() }).where(eq(companies.id, company.id));
    expect(await storeHasPublisher(store)).toBe(false);
  });
});
