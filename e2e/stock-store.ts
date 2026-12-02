// The weekly stock log and sending stock (0.7.4, S9): the fixture catalog the CSV and .xlsx files in e2e/fixtures name,
// carried by SQL where the screens are not what is being tested, and the upload sheet's steps as one helper. The
// company's products carry the fixtures' style numbers; LB-X999 is in no catalog and LB-K250 is in the catalog and
// carried by nobody, the two rows the preview must leave out.

import type { Page } from "@playwright/test";

import { expect, hydrated } from "./fixtures";
import { sql } from "./map-store";

export const CSV = "e2e/fixtures/stock-log.csv";
export const XLSX = "e2e/fixtures/stock-log.xlsx";

/** The catalog the fixtures' rows land on: [style number, name, colour]. */
export const FIXTURE_PRODUCTS = [
  ["LB-T101", "Everyday Crew Tee", "White"],
  ["LB-T102", "Crew Tee Black", "Black"],
  ["LB-T110", "Slub Pocket Tee", "Oatmeal"],
  ["LB-D301", "High-Rise Straight Jean", "Indigo"],
  ["LB-P401", "High-Rise Pant", "Black"],
  ["LB-K210", "Cable Cardigan", "Camel"],
  ["LB-K250", "Merino Polo", "Navy"],
] as const;

/** Adds the fixture products to the company's catalog; returns the product ids by style number. */
export async function addFixtureCatalog(company: string, categoryId: string): Promise<Record<string, string>> {
  const db = sql();
  const [catalog] = await db`select c.id from catalogs c join companies co on co.id = c.company_id where co.name = ${company}`;
  const ids: Record<string, string> = {};
  for (const [styleNumber, name, color] of FIXTURE_PRODUCTS) {
    const [row] = await db`insert into products (catalog_id, name, style_number, category_id, color) values (${catalog.id}, ${name}, ${styleNumber}, ${categoryId}, ${color}) returning id`;
    ids[styleNumber] = String(row.id);
  }
  return ids;
}

/** The store carries the product (as an assignment would make it). */
export async function carry(storeName: string, productId: string): Promise<void> {
  await sql()`insert into store_products (store_id, catalog_id, product_id) select o.id, p.catalog_id, p.id from organization o, products p where o.name = ${storeName} and p.id = ${productId} on conflict do nothing`;
}

/** The number on hand and the sum of the ledger's deltas for a product in a store (they must be equal; null with no movement). */
export async function onHandAndLedger(storeName: string, productId: string): Promise<{ onHand: number | null; ledger: number | null }> {
  const [row] = await sql()`
    select sp.quantity, (select sum(m.delta)::int from stock_movements m where m.store_id = sp.store_id and m.product_id = sp.product_id) as ledger
    from store_products sp join organization o on o.id = sp.store_id where o.name = ${storeName} and sp.product_id = ${productId}`;
  return { onHand: row?.quantity ?? null, ledger: row?.ledger ?? null };
}

/** Every carried product in the store whose cache is not the sum of its movements (always empty). */
export async function ledgerDrift(storeName: string): Promise<string[]> {
  const rows = await sql()`
    select sp.product_id from store_products sp join organization o on o.id = sp.store_id
    where o.name = ${storeName} and sp.quantity is distinct from (select sum(m.delta)::int from stock_movements m where m.store_id = sp.store_id and m.product_id = sp.product_id)`;
  return rows.map((r) => String(r.product_id));
}

/** Clears a store's weekly logs (their lines and movements go with them), for the standalone spec's home store. */
export async function clearLogs(storeName: string): Promise<void> {
  await sql()`delete from stock_reports where store_id in (select id from organization where name = ${storeName})`;
}

export type FileInput = string | { name: string; mimeType: string; buffer: Buffer };

/**
 * Opens /products/stock-log, picks the week and the file and goes through Columns to the preview. `weeksBack` 0 is the
 * default, last full week; 1 is the week before. Returns the week's label ("Nov 23–29").
 */
export async function openPreview(page: Page, file: FileInput, weeksBack = 0): Promise<string> {
  await page.goto("/products/stock-log");
  await hydrated(page);
  await page.getByRole("button", { name: "Upload log" }).click();
  const dialog = page.getByRole("dialog");
  const week = dialog.getByLabel("Week");
  await expect(week).toBeVisible();
  const options = await week.locator("option").allTextContents();
  const last = options.findIndex((o) => o.includes("(last full week)"));
  await week.selectOption({ index: last + weeksBack });
  const label = options[last + weeksBack].replace(/ \(.*\)$/, "");
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByLabel("Weekly stock log file").setInputFiles(file);
  await expect(dialog.getByText("Step 3 of 4: Columns")).toBeVisible();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText("Step 4 of 4: Check and send")).toBeVisible();
  return label;
}

/** Submits an open preview and waits for the sheet to close and the card to say it saved. */
export async function submitPreview(page: Page): Promise<string> {
  await page.getByRole("dialog").getByRole("button", { name: "Submit" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = page.getByRole("status").filter({ hasText: /^Saved the log for/ });
  await expect(saved).toBeVisible();
  return (await saved.textContent()) ?? "";
}

/** A colorway with two sizes whose SKUs are the CSV's LB-P410-30 and LB-P410-32 (the log fills them by size SKU). Returns the product id. */
export async function addSizedPant(company: string, categoryId: string): Promise<string> {
  const db = sql();
  const [catalog] = await db`select c.id from catalogs c join companies co on co.id = c.company_id where co.name = ${company}`;
  const [row] = await db`insert into products (catalog_id, name, style_number, category_id, color) values (${catalog.id}, 'Pull-On Pant', 'LB-P410', ${categoryId}, 'Olive') returning id`;
  await db`insert into product_sizes (catalog_id, product_id, label, sku, position) values (${catalog.id}, ${row.id}, '30', 'LB-P410-30', 0), (${catalog.id}, ${row.id}, '32', 'LB-P410-32', 1)`;
  return String(row.id);
}
