// The seed turns two-factor off for every role of the demo store (the accounts share a password).

import { eq } from "drizzle-orm";
import { afterAll, expect, it } from "vitest";

import { db } from "@/db";
import { roleDefinitions } from "@/db/schema";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { makeWideCompany, teardownWide } from "@/lib/companies/test-wide-roles";
import { addWideRole } from "@/lib/companies/wide-roles-add";

import { turnOffDemoTwoFactor } from "./target";

afterAll(teardownWide);

it("clears requires_two_factor on the store's roles", async () => {
  const store = await makeStore("seed-2fa");
  await db.update(roleDefinitions).set({ requiresTwoFactor: true }).where(eq(roleDefinitions.storeId, store));
  await turnOffDemoTwoFactor(store);
  const rows = await db.select().from(roleDefinitions).where(eq(roleDefinitions.storeId, store));
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((r) => !r.requiresTwoFactor)).toBe(true);
});

it("leaves a company-wide copy alone: the company sets it, not the demo seed", async () => {
  const c = await makeWideCompany("seed-2fa-copy", 1);
  await addWideRole(c.company.id, c.owner, { name: "Educator", below: { kind: "builtin", key: "vm_worker" }, switches: ["view", "products.stock", "products.sale", "planograms.draft"] });
  await db.update(roleDefinitions).set({ requiresTwoFactor: true }).where(eq(roleDefinitions.storeId, c.stores[0].id));
  await turnOffDemoTwoFactor(c.stores[0].id);
  const rows = await db.select().from(roleDefinitions).where(eq(roleDefinitions.storeId, c.stores[0].id));
  expect(rows.filter((r) => r.companyRoleId === null).every((r) => !r.requiresTwoFactor)).toBe(true);
  expect(rows.find((r) => r.name === "Educator")?.requiresTwoFactor).toBe(true);
});
