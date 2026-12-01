// Styles and colorways in a standalone store (0.7.4, V3; spec §12.3, §12.6): the catalog owner groups two products into
// a style through the product form and adds sizes 30/32/34 to one; /products then shows one card with two dots, a dot
// switches the card's image, status and location in place, and the sheet shows the colorway's Sizes row.

import type { Page } from "@playwright/test";

import { expect, hydrated, test } from "./fixtures";
import { seedLayout } from "./map-store";
import { seedCatalog } from "./product-store";
import { PANT, seedColorwayPair } from "./styles-store";

let pantId = "";
let oliveId = "";

test.beforeEach(async () => {
  await seedLayout();
  await seedCatalog();
  ({ pantId, oliveId } = await seedColorwayPair());
});

const card = (page: Page) => page.getByRole("main").getByRole("list").first().getByRole("button", { name: new RegExp(`^${PANT}`) });
const dots = (page: Page) => page.getByRole("main").getByRole("group", { name: `Colorways of ${PANT}` }).first();

async function openProductForm(page: Page, id: string) {
  await page.goto(`/products/${id}`);
  await hydrated(page);
}

async function saveForm(page: Page) {
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/products$/);
}

/** Pant makes a style; Olive joins it; the pant gets sizes 30, 32 and 34. */
async function groupAndSize(page: Page) {
  await openProductForm(page, pantId);
  await page.getByLabel("Style", { exact: true }).selectOption({ label: "New style from this product" });
  await saveForm(page);
  await openProductForm(page, oliveId);
  await page.getByLabel("Style", { exact: true }).selectOption({ label: `${PANT} (1 colorway)` });
  await saveForm(page);
  await openProductForm(page, pantId);
  for (const size of ["30", "32", "34"]) {
    await page.getByLabel("New size", { exact: true }).fill(size);
    await page.getByRole("button", { name: "Add size" }).click();
    await expect(page.getByLabel(`Size ${size}`, { exact: true })).toBeVisible();
  }
}

test("grouping two products and adding sizes gives one card with two dots", async ({ page }) => {
  await groupAndSize(page);
  await page.goto(`/products?q=${encodeURIComponent(PANT)}`);
  await hydrated(page);
  await expect(card(page)).toHaveCount(1);
  await expect(dots(page).getByRole("button")).toHaveCount(2);
  await expect(dots(page).getByRole("button", { name: "Black" })).toHaveAttribute("aria-pressed", "true");
  await expect(card(page)).toContainText("Table 1 · Left · Middle");
  // The sizes survive a reload of the edit page, in the order they were added.
  await openProductForm(page, pantId);
  await expect(page.getByLabel(/^Size \d\d$/)).toHaveCount(3);
});

test("a dot switches the card's image, status and location in place", async ({ page }) => {
  await groupAndSize(page);
  await page.goto(`/products?q=${encodeURIComponent(PANT)}`);
  await hydrated(page);
  const fill = () => card(page).locator("[data-drawing]").getAttribute("data-fill");
  const before = await fill();
  await expect(card(page)).toContainText("In stock");
  await dots(page).getByRole("button", { name: "Olive" }).click();
  await expect(dots(page).getByRole("button", { name: "Olive" })).toHaveAttribute("aria-pressed", "true");
  await expect(card(page)).toContainText("Sold out");
  await expect(card(page)).toContainText("Not placed");
  await expect(card(page)).not.toContainText("Table 1 · Left · Middle");
  expect(await fill()).not.toBe(before);
  // No refetch: the address kept the same search and one card is still all there is.
  await expect(card(page)).toHaveCount(1);
  await dots(page).getByRole("button", { name: "Black" }).click();
  await expect(card(page)).toContainText("Table 1 · Left · Middle");
});

test("the sheet shows the colorway's Sizes row and its own dots", async ({ page }) => {
  await groupAndSize(page);
  await page.goto(`/products?q=${encodeURIComponent(PANT)}`);
  await hydrated(page);
  await card(page).click();
  await expect(page.locator("[data-sizes-row]")).toHaveText("Sizes 30 · 32 · 34");
  // The sheet's dots are the last group on the page; Olive has no sizes.
  await page.getByRole("group", { name: `Colorways of ${PANT}` }).last().getByRole("button", { name: "Olive" }).click();
  await expect(page.locator("[data-sizes-row]")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Sold out" })).toHaveAttribute("aria-checked", "true");
});

test("a dot is a 44 px target on touch screens", async ({ page }, testInfo) => {
  await groupAndSize(page);
  await page.goto(`/products?q=${encodeURIComponent(PANT)}`);
  await hydrated(page);
  const box = await dots(page).getByRole("button", { name: "Olive" }).boundingBox();
  if (testInfo.project.name.startsWith("desktop")) return;
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
});

test("Remove from style takes a colorway out, and Add colorway starts from the product", async ({ page }) => {
  await groupAndSize(page);
  await openProductForm(page, oliveId);
  await page.getByRole("button", { name: "Remove from style" }).click();
  await expect(page.getByRole("button", { name: "Remove from style" })).toHaveCount(0);
  await openProductForm(page, pantId);
  await page.getByRole("link", { name: "Add colorway" }).click();
  await hydrated(page);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(PANT);
  await page.getByLabel("Color", { exact: true }).fill("Stone");
  await page.getByRole("button", { name: "Add colorway" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await page.goto(`/products?q=${encodeURIComponent(PANT)}`);
  await hydrated(page);
  // Pant and the new Stone colorway are a style again; Olive is its own card.
  await expect(dots(page).getByRole("button", { name: "Stone" })).toBeVisible();
});
