// The spreadsheet product import (0.8.6 spec §8). A standalone owner imports a CSV with one bad price, one style already in
// the catalog, one within-file twin and two new categories; re-points a column; imports an .xlsx; a company owner imports into
// the company catalog (nothing carried by a store); a Sales Associate has no entry and is refused the URL.

import { expectRefused } from "./access-page";
import { addCompanyCategory, clearCompanies, makeCatalogCompany, type CatalogPeople } from "./catalog-store";
import { expect, hydrated, test } from "./fixtures";
import { CSV, clearImported, companyImported, openColumns, PREFIX, toCheck, XLSX } from "./import-store";
import { seedLayout } from "./map-store";
import { seedCatalog } from "./product-store";
import { HOME_STORE } from "./test-account";

const importButton = (page: import("@playwright/test").Page, n: number) => page.getByRole("button", { name: `Import ${n} product${n === 1 ? "" : "s"}` });

/** The Import products link: beside Categories from 768 px, in the ⋯ menu on a phone. */
async function importLink(page: import("@playwright/test").Page, menu: string) {
  if ((page.viewportSize()?.width ?? 1280) >= 768) return page.getByRole("link", { name: "Import products" }).filter({ visible: true });
  await page.getByRole("button", { name: menu }).click();
  return page.getByRole("menuitem", { name: "Import products" });
}

test.describe("a standalone owner", () => {
  test.beforeEach(async () => {
    await clearImported(HOME_STORE);
    await seedLayout();
    await seedCatalog();
  });
  test.afterAll(async () => {
    await clearImported(HOME_STORE);
  });

  test("imports a CSV: the preview names every skip, the result lists them, and a new product is found carried In stock", async ({ page }) => {
    await openColumns(page, "/products/import", CSV);
    await expect(page.getByLabel("Name")).toHaveValue("0");
    await expect(page.getByLabel("Style number")).toHaveValue("1");
    await expect(page.getByLabel("Color")).toHaveValue("4");
    await toCheck(page);
    await expect(page.locator("[data-import-totals]")).toHaveText(`2 ready · 3 skipped · 2 new categories: ${PREFIX}Tops, ${PREFIX}Hats`);
    const skipped = page.getByRole("list", { name: "Skipped rows" });
    await expect(skipped).toContainText("Enter a price like 48 or 48.50.");
    await expect(skipped).toContainText("Already in the catalog (style E2E-HRP-01)");
    await expect(skipped).toContainText("Same style number as row 2");
    await importButton(page, 2).click();
    await expect(page.getByText("Imported 2 products.")).toBeVisible();
    await expect(page.getByText("Not imported (3)")).toBeVisible();
    await page.getByRole("link", { name: "See them in Products" }).click();
    await page.goto(`/products?q=${encodeURIComponent(`${PREFIX}Linen`)}`);
    await hydrated(page);
    const card = page.getByRole("main").getByRole("button", { name: new RegExp(`^${PREFIX}Linen Tee`) });
    await expect(card).toBeVisible();
    await expect(card).not.toContainText("Out of stock");
    // Importing the same file again adds nothing: every row is now already there.
    await openColumns(page, "/products/import", CSV);
    await toCheck(page);
    await expect(page.locator("[data-import-totals]")).toHaveText(/^0 ready · 5 skipped/);
    await expect(importButton(page, 0)).toBeDisabled();
  });

  test("re-pointing a column changes the preview, and a missing field is asked for", async ({ page }) => {
    await openColumns(page, "/products/import", CSV);
    await page.getByLabel("Color").selectOption("");
    await expect(page.getByText("Pick the column that holds the color.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.getByLabel("Color").selectOption({ label: "Colour" });
    await page.getByLabel("Category").selectOption({ label: "Brand" });
    await toCheck(page);
    await expect(page.locator("[data-import-totals]")).toHaveText("2 ready · 3 skipped · 1 new category: Acme");
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByLabel("Category")).toHaveValue("2");
  });

  test("imports an .xlsx", async ({ page }) => {
    await openColumns(page, "/products/import", XLSX);
    await toCheck(page);
    await expect(page.locator("[data-import-totals]")).toHaveText(`2 ready · 0 skipped · 1 new category: ${PREFIX}Scarves`);
    await importButton(page, 2).click();
    await expect(page.getByText("Imported 2 products.")).toBeVisible();
  });
});

test.describe("a company owner", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test.describe.configure({ mode: "serial" });
  const suffix = Math.random().toString(36).slice(2, 8);
  const names = { company: `Import Co ${suffix}`, store1: `Imp North ${suffix}`, store2: `Imp South ${suffix}` };
  let people: CatalogPeople;

  test.beforeAll(async ({ browser }, testInfo) => {
    test.setTimeout(300_000);
    people = await makeCatalogCompany(browser, testInfo, names);
    await addCompanyCategory(names.company, "Tees");
  });
  test.afterAll(async () => {
    for (const { context } of Object.values(people ?? {})) await context?.close();
    await clearCompanies();
  });

  test("imports into the company catalog and no store carries the products; a Sales Associate is refused", async () => {
    const page = people.owner.page;
    await page.goto("/company/catalog");
    await hydrated(page);
    await expect(await importLink(page, "More catalog actions")).toHaveAttribute("href", "/company/catalog/import");
    await openColumns(page, "/company/catalog/import", CSV);
    await toCheck(page);
    await expect(page.locator("[data-import-totals]")).toHaveText(`3 ready · 2 skipped · 2 new categories: ${PREFIX}Tops, ${PREFIX}Hats`);
    await importButton(page, 3).click();
    await expect(page.getByText("Imported 3 products.")).toBeVisible();
    await expect(page.getByText("Assign them to stores from the catalog.")).toBeVisible();
    expect(await companyImported(names.company)).toEqual({ products: 3, carried: 0 });

    // The owner's store reads the company's catalog, so its own Products page sends the button to the company import.
    await page.goto("/products");
    await hydrated(page);
    await expect(await importLink(page, "More product actions")).toHaveAttribute("href", "/company/catalog/import");

    const clerk = people.clerk.page;
    await clerk.goto("/products");
    await hydrated(clerk);
    await expect(clerk.getByRole("link", { name: "Import products" })).toHaveCount(0);
    await expectRefused(clerk, "/products/import");
    await clerk.goto("/company/catalog/import");
    await expect(clerk).not.toHaveURL(/\/import$/);
  });
});
