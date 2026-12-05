// Seeds and cleanup for the product import spec (0.8.6). Everything the import makes is named E2E-IMP-, so a
// clean-up by that prefix can't touch the seeded catalog or anyone else's products.

import type { Page } from "@playwright/test";

import { expect, hydrated } from "./fixtures";
import { catalogOf, sql, storeId } from "./map-store";

export const PREFIX = "E2E-IMP-";
export const CSV = "e2e/fixtures/import-products.csv";
export const XLSX = "e2e/fixtures/import-products.xlsx";

/** Removes every product and category the import made in a store's catalog (carried rows first, then products, then categories). */
export async function clearImported(storeName: string): Promise<void> {
  const db = sql();
  const catalog = await catalogOf(await storeId(storeName));
  await db`delete from store_products where catalog_id = ${catalog} and product_id in (select id from products where catalog_id = ${catalog} and (name like ${PREFIX + "%"} or style_number like ${PREFIX + "%"}))`;
  await db`delete from products where catalog_id = ${catalog} and (name like ${PREFIX + "%"} or style_number like ${PREFIX + "%"})`;
  await db`delete from product_categories where catalog_id = ${catalog} and name like ${PREFIX + "%"}`;
}

/** How many products named E2E-IMP-% a company's catalog holds, and how many stores carry any of them. */
export async function companyImported(company: string): Promise<{ products: number; carried: number }> {
  const db = sql();
  const [catalog] = await db`select c.id from catalogs c join companies co on co.id = c.company_id where co.name = ${company}`;
  const [p] = await db`select count(*)::int as n from products where catalog_id = ${catalog.id} and name like ${PREFIX + "%"}`;
  const [c] = await db`select count(*)::int as n from store_products where catalog_id = ${catalog.id} and product_id in (select id from products where catalog_id = ${catalog.id} and name like ${PREFIX + "%"})`;
  return { products: Number(p.n), carried: Number(c.n) };
}

export type FileInput = string | { name: string; mimeType: string; buffer: Buffer };

/** Opens an import page, picks the file and waits for the Columns step. */
export async function openColumns(page: Page, path: string, file: FileInput) {
  await page.goto(path);
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: "Import products" })).toBeVisible();
  await page.getByLabel("Product spreadsheet").setInputFiles(file);
  await expect(page.getByText("Step 2 of 4: Columns")).toBeVisible();
}

/** From Columns to the Check and import step. */
export async function toCheck(page: Page) {
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Step 3 of 4: Check and import")).toBeVisible();
}
