// The shared catalog (0.7.3, C9; spec 4 and 8): a company with two regions, North (store 1) and South (store 2).
// The admin adds a product and assigns it to North; store 1 carries it and store 2 only lists it under Whole
// catalog; store 1 places it, marks it sold out and sets its own image; store 2 carries it from the whole catalog and
// sees the company's image and its own status; delete is refused while it is placed and Force delete removes it. A
// regional manager assigns in their region only, a person without the catalog switch only reads, and un-assigning
// reports the store where the product is placed. Each person is a browser.

import type { Page } from "@playwright/test";

import { addCatalogProduct, assignOpenProduct, cardOf, closeSheet, imageKey, openCatalogSheet, openCompanyCatalog, openStoreProducts, sheetImage } from "./catalog-page";
import { addCompanyCategory, addCompanyProduct, carries, clearCompanies, makeCatalogCompany, placeProduct, seedTableIn, type CatalogPeople } from "./catalog-store";
import { expect, test } from "./fixtures";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

const suffix = Math.random().toString(36).slice(2, 8);
const names = { company: `Catalog Co ${suffix}`, store1: `Cat North ${suffix}`, store2: `Cat South ${suffix}` };
const SHARED = `Shared Tee ${suffix}`;
const REGIONAL = `Regional Tee ${suffix}`;
// A one-pixel PNG: the company's photo, and the store's own.
const PHOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const hasBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

let people: CatalogPeople;
let face1: string;
let companyKey = "";
let ownKey = "";

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  people = await makeCatalogCompany(browser, testInfo, names);
  await addCompanyCategory(names.company, "Tees");
  face1 = await seedTableIn(names.store1);
});
test.afterAll(async () => {
  for (const { context } of Object.values(people ?? {})) await context?.close();
  await clearCompanies();
});

/** A product's sheet in a store, opened from its card. */
async function openStoreSheet(page: Page, name: string, whole = false) {
  await openStoreProducts(page, name, whole);
  await cardOf(page, name).click();
}

test("the admin adds a product and assigns it to North: store 1 carries it, store 2 only lists it", async () => {
  const admin = people.admin.page;
  await addCatalogProduct(admin, { name: SHARED, category: "Tees", color: "Navy", photo: hasBlob() ? PHOTO : undefined });
  await openCompanyCatalog(admin, SHARED);
  await expect(cardOf(admin, SHARED)).toContainText("Carried in 0 of 2 stores");
  await openCatalogSheet(admin, SHARED);
  if (hasBlob()) companyKey = await imageKey(sheetImage(admin, SHARED));
  await assignOpenProduct(admin, "North");
  await closeSheet(admin, SHARED);
  await expect(cardOf(admin, SHARED)).toContainText("Carried in 1 of 2 stores");

  const one = people.manager1.page;
  await openStoreProducts(one, SHARED);
  await expect(cardOf(one, SHARED)).toBeVisible();
  await expect(cardOf(one, SHARED)).not.toContainText("Not carried here");

  const two = people.manager2.page;
  await openStoreProducts(two, SHARED);
  await expect(two.getByText("This store doesn't carry any products yet.")).toBeVisible();
  await expect(cardOf(two, SHARED)).toHaveCount(0);
  await openStoreProducts(two, SHARED, true);
  await expect(cardOf(two, SHARED)).toContainText("Not carried here");
});

test("store 1 places it, marks it sold out and uses its own image", async () => {
  await placeProduct(names.store1, SHARED, face1);
  const one = people.manager1.page;
  await openStoreSheet(one, SHARED);
  await expect(one.getByText("Table 1").first()).toBeVisible();
  await one.getByRole("radio", { name: "Sold out" }).click();
  await expect(one.getByRole("radio", { name: "Sold out" })).toHaveAttribute("aria-checked", "true");
  test.skip(!hasBlob(), "Needs the dev Blob store for the store's own image.");
  await expect(sheetImage(one, SHARED)).toBeVisible();
  expect(await imageKey(sheetImage(one, SHARED))).toBe(companyKey);
  await one.getByLabel("Use our own image").setInputFiles({ name: "own.png", mimeType: "image/png", buffer: PHOTO });
  await expect(one.getByRole("button", { name: "Use the company image" })).toBeVisible();
  await expect.poll(() => imageKey(sheetImage(one, SHARED))).not.toBe(companyKey);
  ownKey = await imageKey(sheetImage(one, SHARED));
});

test("store 2 carries it from Whole catalog: in stock, with the company image", async () => {
  const two = people.manager2.page;
  await openStoreSheet(two, SHARED, true);
  await expect(two.getByText("Not carried here").last()).toBeVisible();
  await two.getByRole("button", { name: "Carry", exact: true }).click();
  // Its own status, not store 1's sold out.
  await expect(two.getByRole("radio", { name: "In stock" })).toHaveAttribute("aria-checked", "true");
  await expect(two.getByRole("radio", { name: "Sold out" })).toHaveAttribute("aria-checked", "false");
  expect(await carries(names.store2, SHARED)).toBe(true);
  if (!hasBlob()) return;
  const image = sheetImage(two, SHARED);
  await expect(image).toBeVisible();
  expect(await imageKey(image)).toBe(companyKey);
  expect(await imageKey(image)).not.toBe(ownKey);
  const src = (await image.getAttribute("src"))!;
  expect((await two.request.get(src)).ok()).toBe(true);
});

test("delete is refused while it is placed; Force delete removes it from both stores", async () => {
  const admin = people.admin.page;
  await openCompanyCatalog(admin, SHARED);
  await openCatalogSheet(admin, SHARED);
  await admin.getByRole("button", { name: "Delete", exact: true }).click();
  const plain = admin.getByRole("dialog", { name: `Delete ${SHARED}?` });
  await plain.getByRole("button", { name: "Delete product" }).click();
  await expect(plain.getByRole("alert")).toContainText("Placed in 1 store.");
  await expect(plain.getByRole("alert")).toContainText("Stores must stop carrying it first, or use Force delete.");
  await plain.getByRole("button", { name: "Close" }).click();
  await expect(plain).toBeHidden();

  await admin.getByRole("button", { name: "Force delete", exact: true }).click();
  const force = admin.getByRole("dialog", { name: `Force delete ${SHARED}?` });
  await expect(force.getByText(/Placed in 1 store: removes it from 1 location\./)).toBeVisible();
  await force.getByLabel("Type the product's name to confirm").fill(SHARED);
  await force.getByRole("button", { name: "Force delete product" }).click();
  await expect(force).toBeHidden();
  await openCompanyCatalog(admin, SHARED);
  await expect(admin.getByText(`No products match “${SHARED}”.`)).toBeVisible();

  for (const person of [people.manager1, people.manager2]) {
    await openStoreProducts(person.page, SHARED, true);
    await expect(person.page.getByText(`No products match “${SHARED}”.`)).toBeVisible();
  }
});

test("a regional manager sees counts in their region and assigns to it only", async () => {
  await addCompanyProduct(names.company, { name: REGIONAL, categoryId: await addCompanyCategory(names.company, "Regional Tees") });
  const page = people.regional.page;
  await openCompanyCatalog(page, REGIONAL);
  await expect(cardOf(page, REGIONAL)).toContainText("Carried in 0 of 1 store in North");
  // Reads the catalog, edits none of it.
  await expect(page.getByRole("link", { name: "Add product" })).toHaveCount(0);
  await openCatalogSheet(page, REGIONAL);
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Force delete", exact: true })).toHaveCount(0);
  const groups = page.getByLabel("Assign to").locator("option");
  await expect(groups).toHaveText(["North"]);
  await assignOpenProduct(page, "North");
  await closeSheet(page, REGIONAL);
  await expect(cardOf(page, REGIONAL)).toContainText("Carried in 1 of 1 store in North");
  expect(await carries(names.store1, REGIONAL)).toBe(true);
  expect(await carries(names.store2, REGIONAL)).toBe(false);
});

test("a person without the catalog switch sees Set by the company and no edit controls", async () => {
  const page = people.clerk.page;
  await openStoreSheet(page, REGIONAL);
  await expect(page.getByText(`Set by ${names.company}`)).toBeVisible();
  for (const control of ["Use our own image", "Stop carrying", "Carry"]) {
    await expect(page.getByRole("button", { name: control, exact: true })).toHaveCount(0);
  }
  await expect(page.getByLabel("Use our own image")).toHaveCount(0);
  // The store's own manager chooses what the store carries.
  const manager = people.manager1.page;
  await openStoreProducts(manager, REGIONAL);
  // The definitions are the company's: no Add product or Categories to be refused at.
  await expect(manager.getByRole("link", { name: "Add product" })).toHaveCount(0);
  await expect(manager.getByRole("link", { name: "Categories" })).toHaveCount(0);
  await cardOf(manager, REGIONAL).click();
  await expect(manager.getByRole("button", { name: "Stop carrying", exact: true })).toBeVisible();
  await expect(manager.getByText(`Set by ${names.company}`)).toBeVisible();
});

test("un-assigning keeps a store's own Carry and reports the store where it is placed", async () => {
  // South carries it on its own; North carries it through the assignment and has it placed.
  const two = people.manager2.page;
  await openStoreSheet(two, REGIONAL, true);
  await two.getByRole("button", { name: "Carry", exact: true }).click();
  await expect(two.getByRole("radio", { name: "In stock" })).toBeVisible();
  await placeProduct(names.store1, REGIONAL, face1);

  const admin = people.admin.page;
  await openCompanyCatalog(admin, REGIONAL);
  await expect(cardOf(admin, REGIONAL)).toContainText("Carried in 2 of 2 stores");
  await openCatalogSheet(admin, REGIONAL);
  await admin.getByRole("button", { name: `Un-assign ${REGIONAL} from North` }).click();
  await expect(admin.getByRole("status").filter({ hasText: "Still carried in 1 store where it's placed or has stock." })).toBeVisible();
  expect(await carries(names.store1, REGIONAL)).toBe(true);
  expect(await carries(names.store2, REGIONAL)).toBe(true);
});
