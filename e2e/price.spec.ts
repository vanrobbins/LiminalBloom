// Product price (0.7.7 spec §8): the owner of a standalone store sets two prices on the product form and the
// Planogram Detail Prices block matches a hand sum (Average and By space); resizing a tile in the draft changes By
// space and not Average; a past version reads "At today's prices"; a company catalog price shows on a company store;
// the public link page and the print page carry no "$". Table 1 holds the pant (4 x 2 cells) and, once added, the
// tee (4 x 2): $48.00 and $30.00 average $39.00 either way; the tee widened to 3 ft is 6 x 2, so By space is
// (4800 x 8 + 3000 x 12) / 20 = $37.20.

import type { Browser, Page, TestInfo } from "@playwright/test";

import { assignOpenProduct, cardOf, closeSheet, openCatalogSheet, openCompanyCatalog, openStoreProducts } from "./catalog-page";
import { addCompanyCategory, clearCompanies, makeCatalogCompany, type CatalogPeople } from "./catalog-store";
import { expect, hydrated, test } from "./fixtures";
import { addTee, change } from "./live-planogram-page";
import { resetLayout } from "./map-store";
import { PANT_STYLE, priceCentsOf, productIdOf, setPriceCents, TEE_STYLE } from "./price-store";
import { actAs, seedAdjustable, type AdjustSeed } from "./quick-adjust-store";
import { cleanShare, removeSharePhoto, seedShareable } from "./share-store";

const prices = (page: Page) => page.getByRole("region", { name: "Prices" }).filter({ visible: true });
const escape = (text: string) => text.replace(/[$.]/g, "\\$&");
const figures = (page: Page, average: string, bySpace: string) =>
  expect(prices(page)).toContainText(new RegExp(`Average\\s*${escape(average)}\\s*By space\\s*${escape(bySpace)}`));

/** Types a price into a product's form and saves it. */
async function savePrice(page: Page, id: string, text: string) {
  await page.goto(`/products/${id}`);
  await hydrated(page);
  await page.getByLabel("Price").fill(text);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/products(\?|$)/);
}

test.describe("a standalone store", () => {
  let seed: AdjustSeed;
  test.beforeEach(async () => {
    seed = await seedAdjustable();
  });
  test.afterAll(async () => {
    await resetLayout();
  });

  test("two prices set on the form give a hand-summed Average and By space; a resize moves By space; a past version says today's prices", async ({ page }, info) => {
    // The form: a bad price is refused in the field, a good one saved as cents.
    const pantId = await productIdOf(PANT_STYLE);
    await page.goto(`/products/${pantId}`);
    await hydrated(page);
    await page.getByLabel("Price").fill("abc");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Enter a price like 48 or 48.50.")).toBeVisible();
    await savePrice(page, pantId, "$48");
    expect(await priceCentsOf(PANT_STYLE)).toBe(4800);
    await savePrice(page, await productIdOf(TEE_STYLE), "30.00");
    expect(await priceCentsOf(TEE_STYLE)).toBe(3000);

    // The floor holds the pant alone: one price.
    await page.goto(`/planograms/${seed.fixtureId}`);
    await hydrated(page);
    await figures(page, "$48.00", "$48.00");
    await expect(prices(page)).not.toContainText("At today's prices");

    // The tee joins in the draft: (4800 + 3000) / 2, and equal cells give the same By space.
    await addTee(page);
    await figures(page, "$39.00", "$39.00");

    // The tee widened to 3 ft takes 12 cells to the pant's 8: Average stays, By space is (4800 x 8 + 3000 x 12) / 20.
    await change(page, "E2E Pocket Tee", "Width (ft)", "3", info);
    await figures(page, "$39.00", "$37.20");

    // Version 1 is the pant alone, priced as it is today.
    await page.goto(`/planograms/${seed.fixtureId}?version=1`);
    await hydrated(page);
    await figures(page, "$48.00", "$48.00");
    await expect(prices(page)).toContainText("At today's prices");
  });

  test("a product with no price is left out, never counted as $0; the block hides when nothing is priced", async ({ page }) => {
    await setPriceCents(PANT_STYLE, 4800);
    await page.goto(`/planograms/${seed.fixtureId}`);
    await hydrated(page);
    await figures(page, "$48.00", "$48.00");
    await addTee(page);
    await expect(prices(page)).toContainText("1 of 2 products priced");
    await figures(page, "$48.00", "$48.00");
    await setPriceCents(PANT_STYLE, null);
    await page.reload();
    await hydrated(page);
    await expect(page.getByRole("region", { name: "Prices" })).toHaveCount(0);
  });
});

test.describe("a published planogram seen from outside", () => {
  let seed: AdjustSeed;
  test.beforeEach(async () => {
    seed = await seedShareable();
    await setPriceCents(PANT_STYLE, 4800);
  });
  test.afterEach(async () => {
    await actAs("store_manager");
    await cleanShare();
  });
  test.afterAll(async () => {
    await removeSharePhoto();
    await resetLayout();
  });

  async function signedOut(browser: Browser, info: TestInfo) {
    const { viewport, hasTouch, isMobile, colorScheme, baseURL } = info.project.use;
    return browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, viewport, hasTouch, isMobile, colorScheme });
  }

  test("the public link page and the print page show no price", async ({ page, browser }, info) => {
    // The price is on the app's own screen, so the data is there to leak.
    await page.goto(`/planograms/${seed.fixtureId}`);
    await hydrated(page);
    await figures(page, "$48.00", "$48.00");

    await page.goto(`/print/planograms/${seed.fixtureId}`);
    await expect(page.locator("[data-print-root]")).toBeVisible();
    await expect(page.locator("[data-key-row]")).toHaveCount(1);
    expect(await page.locator("body").innerText()).not.toContain("$");
    expect(await page.content()).not.toContain("priceCents");

    await page.goto(`/planograms/${seed.fixtureId}`);
    await hydrated(page);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await page.getByRole("button", { name: "Make a public link" }).click();
    const url = await page.locator("[data-new-link]").getByRole("textbox").inputValue();
    const guest = await signedOut(browser, info);
    try {
      const view = await guest.newPage();
      await view.goto(url);
      await expect(view.locator("[data-print-root]")).toBeVisible();
      await expect(view.locator("[data-key-row]")).toHaveCount(1);
      expect(await view.locator("body").innerText()).not.toContain("$");
      expect(await view.content()).not.toContain("priceCents");
    } finally {
      await guest.close();
    }
  });
});

test.describe("a company store", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test.describe.configure({ mode: "serial" });

  const suffix = Math.random().toString(36).slice(2, 8);
  const names = { company: `Price Co ${suffix}`, store1: `Price North ${suffix}`, store2: `Price South ${suffix}` };
  const NAME = `Priced Tee ${suffix}`;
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

  test("the catalog editor sets a price and a store that carries the product shows it", async () => {
    const admin = people.admin.page;
    await admin.goto("/company/catalog/new");
    await hydrated(admin);
    await admin.getByLabel("Name").fill(NAME);
    await admin.getByLabel("Category").selectOption({ label: "Tees" });
    await admin.getByLabel("Color", { exact: true }).fill("Navy");
    await admin.getByLabel("Price").fill("64.50");
    await admin.getByRole("button", { name: "Add product" }).click();
    await expect(admin).toHaveURL(/\/company\/catalog$/);
    await openCompanyCatalog(admin, NAME);
    await openCatalogSheet(admin, NAME);
    await expect(admin.getByText("$64.50").first()).toBeVisible();
    await assignOpenProduct(admin, "North");
    await closeSheet(admin, NAME);

    const one = people.manager1.page;
    await openStoreProducts(one, NAME);
    await cardOf(one, NAME).click();
    await expect(one.getByText("$64.50").first()).toBeVisible();
    // The store reads the company's price; it has no field to change it.
    await expect(one.getByRole("textbox", { name: "Price" })).toHaveCount(0);
  });
});
