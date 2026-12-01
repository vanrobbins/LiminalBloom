// Screens of the shared catalog spec (0.7.3, C9): /company/catalog for the company, /products for a store.

import type { Locator, Page } from "@playwright/test";

import { expect, hydrated } from "./fixtures";

/** The product's card in the list (the card itself, not its menu button, whose name also holds the product's). */
export const cardOf = (page: Page, name: string) => page.getByRole("main").getByRole("button", { name: new RegExp(`^${name}`) });

/** /company/catalog, searched for one product when a name is given. */
export async function openCompanyCatalog(page: Page, name = "") {
  await page.goto(name ? `/company/catalog?q=${encodeURIComponent(name)}` : "/company/catalog");
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: "Catalog" })).toBeVisible();
}

/** /products searched for one product; `whole` adds the filter that lists what the store does not carry. */
export async function openStoreProducts(page: Page, name: string, whole = false) {
  await page.goto(`/products?q=${encodeURIComponent(name)}${whole ? "&catalog=whole" : ""}`);
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: "Products" })).toBeVisible();
}

/** Adds a product on /company/catalog/new, with a photo when one is given, and waits for the catalog. */
export async function addCatalogProduct(page: Page, p: { name: string; category: string; color: string; photo?: Buffer }) {
  await page.goto("/company/catalog/new");
  await hydrated(page);
  await page.getByLabel("Name").fill(p.name);
  await page.getByLabel("Category").selectOption({ label: p.category });
  await page.getByLabel("Color", { exact: true }).fill(p.color);
  if (p.photo) await page.getByLabel("Choose image").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: p.photo });
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page).toHaveURL(/\/company\/catalog$/);
}

/** Opens the product's sheet from its card on /company/catalog. */
export async function openCatalogSheet(page: Page, name: string) {
  await cardOf(page, name).click();
  await expect(page.getByRole("heading", { name: "Assigned to" })).toBeVisible();
}

/** Assigns the opened product to a group ("All stores" or a region's name) and waits for the notice. */
export async function assignOpenProduct(page: Page, group: string) {
  await page.getByLabel("Assign to").selectOption({ label: group });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: `Assigned to ${group}.` })).toBeVisible();
}

/** The product's photo in an open sheet. */
export const sheetImage = (page: Page, name: string) => page.getByRole("img", { name, exact: true });

/** The image key in an image's address (`?v=...`). */
export async function imageKey(image: Locator): Promise<string> {
  const src = (await image.getAttribute("src")) ?? "";
  return new URL(src, "http://x").searchParams.get("v") ?? "";
}

/** Closes an open sheet or side panel: on a phone the sheet is a dialog that hides the list behind it. */
export async function closeSheet(page: Page, name: string) {
  await page.keyboard.press("Escape");
  await expect(cardOf(page, name)).toBeVisible();
}
