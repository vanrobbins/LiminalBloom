// Volume groups and climate on /company (0.7.4, S4; spec 4.3, 4.4, 5.2, 5.3): the owner makes Low and High, sets
// West to Cold and one store to Hot, assigns a product to High and then to Cold, and only the stores in the group
// carry it. The Assign picker lists the climates some store has, and nothing else.

import { addCompanyCategory, addCompanyProduct, carries, clearCompanies, joinCompanyCatalog } from "./catalog-store";
import { openCatalogSheet, openCompanyCatalog } from "./catalog-page";
import { addRegionAndStore, newEmail, newGuest, signUpOwnerWithStore } from "./company-store";
import { expect, hydrated, test } from "./fixtures";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

const suffix = Math.random().toString(36).slice(2, 8);
const company = `Groups Co ${suffix}`;
const north = `Groups North ${suffix}`;
const west = `Groups West ${suffix}`;
const PRODUCT = `E2E Grouped Tee ${suffix}`;
const OTHER = `E2E Cold Tee ${suffix}`;

let owner: Awaited<ReturnType<typeof newGuest>>;

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  owner = await newGuest(browser, testInfo);
  await signUpOwnerWithStore(owner.page, newEmail(), north, company);
  await joinCompanyCatalog(north, company);
  await addRegionAndStore(owner.page, "West", west);
  const category = await addCompanyCategory(company, "Tops");
  await addCompanyProduct(company, { name: PRODUCT, categoryId: category });
  await addCompanyProduct(company, { name: OTHER, categoryId: category });
});
test.afterAll(async () => {
  await owner?.context.close();
  await clearCompanies();
});

const section = (name: string) => owner.page.getByRole("region", { name: new RegExp(`^${name}`) });
const rowOf = (name: string, text: string) => section(name).getByRole("listitem").filter({ hasText: text });

async function pick(row: ReturnType<typeof rowOf>, item: string, label: string, value: string, confirm: string) {
  const page = owner.page;
  await row.getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: item }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label).selectOption({ label: value });
  await dialog.getByRole("button", { name: confirm }).click();
  await expect(dialog).toHaveCount(0);
}

test("the owner adds Low and High, sets volumes and climates, and the rows say where each comes from", async () => {
  const page = owner.page;
  await page.goto("/company");
  await hydrated(page);
  for (const name of ["Low", "High"]) {
    await page.getByRole("button", { name: "Add volume group" }).click();
    await page.getByRole("dialog").getByLabel("Name").fill(name);
    await page.getByRole("dialog").getByRole("button", { name: "Add volume group" }).click();
    await expect(section("Volume").getByText(name, { exact: true })).toBeVisible();
  }
  await pick(rowOf("Stores", north), "Set volume", "Volume", "High", "Save volume");
  await pick(rowOf("Stores", west), "Set volume", "Volume", "Low", "Save volume");
  await expect(section("Volume").getByRole("listitem").filter({ hasText: "High" })).toContainText("1 store");

  await pick(rowOf("Regions", "West"), "Set climate", "Climate", "Cold", "Save climate");
  await expect(rowOf("Regions", "West")).toContainText("Climate: Cold");
  await expect(rowOf("Stores", west)).toContainText("Volume: Low · Climate: Cold (from West)");

  await pick(rowOf("Stores", north), "Set climate", "Climate", "Hot", "Save climate");
  await expect(rowOf("Stores", north)).toContainText("Volume: High · Climate: Hot (set for this store)");
});

test("the store's own settings page shows its volume and climate, read-only", async () => {
  const page = owner.page;
  await page.goto("/store");
  await hydrated(page);
  // The owner works in the West store (the last one added).
  await expect(page.getByText("Volume: Low · Climate: Cold (from West)")).toBeVisible();
});

test("the Assign picker lists the volume groups and only the climates some store has", async () => {
  const page = owner.page;
  await openCompanyCatalog(page, PRODUCT);
  await openCatalogSheet(page, PRODUCT);
  const options = await page.getByLabel("Assign to").locator("option").allTextContents();
  expect(options).toEqual(expect.arrayContaining(["All stores", "Volume: High", "Volume: Low", "Climate: Cold", "Climate: Hot"]));
  expect(options).not.toContain("Climate: Temperate");
});

test("assigning to High is carried by High stores only; assigning to Cold reaches the Cold store", async () => {
  const page = owner.page;
  await openCompanyCatalog(page, PRODUCT);
  await openCatalogSheet(page, PRODUCT);
  await page.getByLabel("Assign to").selectOption({ label: "Volume: High" });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Assigned to High." })).toBeVisible();
  await expect(page.getByText("Volume: High", { exact: true }).first()).toBeVisible();
  expect(await carries(north, PRODUCT)).toBe(true);
  expect(await carries(west, PRODUCT)).toBe(false);

  await openCompanyCatalog(page, OTHER);
  await openCatalogSheet(page, OTHER);
  await page.getByLabel("Assign to").selectOption({ label: "Climate: Cold" });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Assigned to Cold stores." })).toBeVisible();
  expect(await carries(west, OTHER)).toBe(true);
  expect(await carries(north, OTHER)).toBe(false);
});

test("deleting High explains what it clears, and the stores keep what they carry", async () => {
  const page = owner.page;
  await page.goto("/company");
  await hydrated(page);
  await rowOf("Volume", "High").getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("dialog")).toContainText("1 store loses its volume group. 1 product assignment to High is removed; stores keep what they carry.");
  await page.getByRole("dialog").getByRole("button", { name: "Delete volume group" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(section("Volume").getByText("High", { exact: true })).toHaveCount(0);
  expect(await carries(north, PRODUCT)).toBe(true);
});
