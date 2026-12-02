// The weekly stock log and sending stock in a company (0.7.4, S9; spec §8): the admin makes volume groups Low and High,
// sets South to Cold and store 1 to Hot, assigns a product to High (only store 1 carries it) and sends stock; store 1's
// manager uploads the CSV fixture (one unknown style, one uncarried), re-uploads the week, then the .xlsx for an earlier
// week; the product sheets, history and /company's Weekly logs read it back; a Sales Associate has no Upload; a Regional
// Manager sends to their region only. Every number is checked against the ledger. Each person is a browser.

import type { Page } from "@playwright/test";

import { cardOf, openCatalogSheet, openCompanyCatalog, openStoreProducts } from "./catalog-page";
import { addCompanyCategory, clearCompanies, makeCatalogCompany, type CatalogPeople } from "./catalog-store";
import { expect, hydrated, test } from "./fixtures";
import { CSV, XLSX, addFixtureCatalog, addSizedPant, carry, ledgerDrift, onHandAndLedger, openPreview, submitPreview } from "./stock-store";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

const suffix = Math.random().toString(36).slice(2, 8);
const names = { company: `Stock Co ${suffix}`, store1: `Stock North ${suffix}`, store2: `Stock South ${suffix}` };

let people: CatalogPeople;
let id: Record<string, string> = {};
let week = "";

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  people = await makeCatalogCompany(browser, testInfo, names);
  const tops = await addCompanyCategory(names.company, "Tops");
  id = await addFixtureCatalog(names.company, tops);
  id["LB-P410"] = await addSizedPant(names.company, tops);
  // Store 1 carries all but the Merino Polo; store 2 carries the Everyday Crew Tee. The pant is assigned from the screen.
  for (const style of ["LB-T101", "LB-T102", "LB-T110", "LB-D301", "LB-K210"]) await carry(names.store1, id[style]);
  await carry(names.store1, id["LB-P410"]);
  await carry(names.store2, id["LB-T101"]);
});
test.afterAll(async () => {
  for (const { context } of Object.values(people ?? {})) await context?.close();
  await clearCompanies();
});

const section = (page: Page, name: string) => page.getByRole("region", { name: new RegExp(`^${name}`) });
const rowOf = (page: Page, region: string, text: string) => section(page, region).getByRole("listitem").filter({ hasText: text });

async function pick(row: ReturnType<typeof rowOf>, page: Page, item: string, label: string, value: string, confirm: string) {
  await row.getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: item }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label).selectOption({ label: value });
  await dialog.getByRole("button", { name: confirm }).click();
  await expect(dialog).toHaveCount(0);
}

/** The "Stock in stores" section of the open company sheet. */
const stockSection = (page: Page) => page.getByRole("region", { name: "Stock in stores" });

async function openSheetOf(page: Page, style: string, name: string) {
  await openCompanyCatalog(page, style);
  await openCatalogSheet(page, name);
  await expect(stockSection(page)).toBeVisible();
}

/** A product's sheet in a store, opened from its card (a company store has no /products/[id] without the catalog switch). */
async function openStoreSheet(page: Page, style: string, name: string) {
  await openStoreProducts(page, style);
  await cardOf(page, name).click();
  await expect(page.locator("[data-stock-row]")).toBeVisible();
}

/** "Nov 23" for a week's label "Nov 23–29". */
const weekOf = (label: string) => label.split("–")[0];

test("the admin makes Low and High, sets South to Cold and store 1 to Hot, and assigns the pant to High", async () => {
  const page = people.admin.page;
  await page.goto("/company");
  await hydrated(page);
  for (const name of ["Low", "High"]) {
    await page.getByRole("button", { name: "Add volume group" }).click();
    await page.getByRole("dialog").getByLabel("Name").fill(name);
    await page.getByRole("dialog").getByRole("button", { name: "Add volume group" }).click();
    await expect(section(page, "Volume").getByText(name, { exact: true })).toBeVisible();
  }
  await pick(rowOf(page, "Stores", names.store1), page, "Set volume", "Volume", "High", "Save volume");
  await pick(rowOf(page, "Stores", names.store2), page, "Set volume", "Volume", "Low", "Save volume");
  await pick(rowOf(page, "Regions", "South"), page, "Set climate", "Climate", "Cold", "Save climate");
  await pick(rowOf(page, "Stores", names.store1), page, "Set climate", "Climate", "Hot", "Save climate");
  await expect(rowOf(page, "Stores", names.store2)).toContainText("Climate: Cold (from South)");

  await openCompanyCatalog(page, "LB-P401");
  await openCatalogSheet(page, "High-Rise Pant");
  await page.getByLabel("Assign to").selectOption({ label: "Volume: High" });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Assigned to High." })).toBeVisible();
  expect((await onHandAndLedger(names.store1, id["LB-P401"])).onHand).toBeNull();
});

test("sending the pant to Cold reaches no store; sending to all stores reaches store 1 and names store 2", async () => {
  const page = people.admin.page;
  await openSheetOf(page, "LB-P401", "High-Rise Pant");
  await expect(stockSection(page)).toContainText("0 on hand · 0 sold last week · 1 store · 1 without last week's log");
  await stockSection(page).getByRole("button", { name: "Send stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Send High-Rise Pant" });
  await dialog.getByLabel("Send to").selectOption({ label: "Cold" });
  await dialog.getByLabel("Number for every store").fill("12");
  await expect(dialog.getByTestId("send-reach")).toContainText("No store in Cold carries it. Assign it to them first.");
  await expect(dialog.getByRole("button", { name: "Send stock" })).toBeDisabled();

  await dialog.getByLabel("Send to").selectOption({ label: "All stores" });
  await dialog.getByLabel("Number for every store").fill("12");
  await expect(dialog.getByTestId("send-reach")).toContainText("12 to 1 store. 1 store doesn't carry it.");
  await dialog.getByRole("button", { name: "Send stock" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(stockSection(page).getByTestId("send-result")).toHaveText(`Sent 12 to 1 store. 1 store doesn't carry it: ${names.store2}. Assign it to them first.`);
  await expect(stockSection(page).getByRole("list", { name: "Sent history" })).toContainText("All stores · 12 to 1 store · 1 store didn't carry it");
  await expect(stockSection(page)).toContainText("12 on hand");
  expect(await onHandAndLedger(names.store1, id["LB-P401"])).toEqual({ onHand: 12, ledger: 12 });
  expect(await onHandAndLedger(names.store2, id["LB-P401"])).toEqual({ onHand: null, ledger: null });
});

test("a Sales Associate sees the log screen with no Upload log", async () => {
  const page = people.clerk.page;
  await page.goto("/products/stock-log");
  await hydrated(page);
  await expect(page.getByRole("heading", { name: "This week's log" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload log" })).toHaveCount(0);
});

test("store 1's manager uploads the CSV: the preview leaves out the unknown and the uncarried style, and Submit saves eight", async () => {
  const page = people.manager1.page;
  week = await openPreview(page, CSV);
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("[data-log-totals]")).toHaveText("7 products · 71 on hand · 27 sold · 2 rows skipped");
  const skipped = dialog.locator("[data-skip-list]");
  await expect(skipped).toContainText("No product with style LB-X999");
  await expect(skipped).toContainText("Not carried here");
  expect(await submitPreview(page)).toBe(`Saved the log for ${week}: 8 lines.`);

  // The 12 sent became 0 (the log said 0 on hand): a movement of -12, so the ledger still sums to the number.
  expect(await onHandAndLedger(names.store1, id["LB-P401"])).toEqual({ onHand: 0, ledger: 0 });
  expect(await onHandAndLedger(names.store1, id["LB-T101"])).toEqual({ onHand: 14, ledger: 14 });
  expect(await onHandAndLedger(names.store1, id["LB-T110"])).toEqual({ onHand: 22, ledger: 22 });
  expect(await onHandAndLedger(names.store1, id["LB-K250"])).toEqual({ onHand: null, ledger: null });
  await expect(page.locator("[data-this-week]")).toContainText("Sent by manager1");
});

test("the product sheet shows on hand and sold, the pant's mismatch hint, and the history lists the log and the send", async () => {
  const page = people.manager1.page;
  await openStoreProducts(page, "LB-T101");
  await expect(cardOf(page, "Everyday Crew Tee")).toContainText("14 on hand");
  await openStoreSheet(page, "LB-T101", "Everyday Crew Tee");
  await expect(page.locator("[data-stock-row]")).toContainText("14 on hand · sold 6 last week");

  await openStoreSheet(page, "LB-P401", "High-Rise Pant");
  await expect(page.locator("[data-stock-row]")).toContainText("0 on hand · sold 4 last week");
  await expect(page.locator("[data-stock-hint]")).toContainText("0 on hand, but marked in stock");

  const history = page.locator("[data-stock-history]");
  await expect(history).toContainText(`Weekly log, week of ${weekOf(week)}: 0 on hand, 4 sold · manager1`);
  await expect(history).toContainText(`12 arrived from ${names.company}`);
});

test("the sized pant came in by size SKU: the company sheet shows each size, and sending 2 of size 32 raises that size", async () => {
  const page = people.admin.page;
  await openSheetOf(page, "LB-P410", "Pull-On Pant");
  const one = stockSection(page).getByRole("listitem").filter({ hasText: names.store1 }).first();
  await expect(one).toContainText("10 on hand");
  await expect(one).toContainText("30: 4");
  await expect(one).toContainText("32: 6");
  await stockSection(page).getByRole("button", { name: "Send stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Send Pull-On Pant" });
  await dialog.getByLabel("Send to").selectOption({ label: names.store1 });
  await dialog.getByLabel("Every store 30").fill("0");
  await dialog.getByLabel("Every store 32").fill("2");
  await dialog.getByRole("button", { name: "Send stock" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(one).toContainText("12 on hand");
  await expect(one).toContainText("30: 4");
  await expect(one).toContainText("32: 8");
  expect(await onHandAndLedger(names.store1, id["LB-P410"])).toEqual({ onHand: 12, ledger: 12 });
});

test("uploading the same week again says what it replaces, and the first log reads (replaced)", async () => {
  const page = people.manager1.page;
  await openPreview(page, CSV);
  await expect(page.getByRole("dialog")).toContainText("Replaces the log manager1 sent");
  await submitPreview(page);
  expect(await onHandAndLedger(names.store1, id["LB-T101"])).toEqual({ onHand: 14, ledger: 14 });
  await openStoreSheet(page, "LB-T101", "Everyday Crew Tee");
  await expect(page.locator("[data-stock-history]")).toContainText("(replaced)");
});

test("a second send to all stores, by volume, gives High its number; store 1 is at 12 again", async () => {
  const page = people.admin.page;
  await openSheetOf(page, "LB-P401", "High-Rise Pant");
  await stockSection(page).getByRole("button", { name: "Send stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Send High-Rise Pant" });
  await dialog.getByRole("button", { name: "By volume" }).click();
  await dialog.getByLabel("High number").fill("12");
  await dialog.getByLabel("Low number").fill("5");
  await expect(dialog.getByTestId("send-reach")).toContainText("High: 12 × 1 store · 12 in all. 1 store doesn't carry it.");
  await dialog.getByRole("button", { name: "Send stock" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(stockSection(page).getByTestId("send-result")).toContainText("Sent 12 to 1 store.");
  expect(await onHandAndLedger(names.store1, id["LB-P401"])).toEqual({ onHand: 12, ledger: 12 });
});

test("the .xlsx fixture works for an earlier week: the log is saved and on hand stays what the newest log and the send left", async () => {
  const page = people.manager1.page;
  const older = await openPreview(page, XLSX, 1);
  await expect(page.getByRole("dialog").locator("[data-log-totals]")).toHaveText("6 products · 61 on hand · 24 sold · 2 rows skipped");
  const saved = await submitPreview(page);
  expect(saved).toContain(`Saved the log for ${older}: 6 lines.`);
  expect(saved).toContain("older than a log already sent, so on hand was not changed");
  // A late log leaves the number alone: the pant is still at 12, not the 0 this file says.
  expect(await onHandAndLedger(names.store1, id["LB-P401"])).toEqual({ onHand: 12, ledger: 12 });
  // The history is movements, and a late log makes none; the log screen lists it with its numbers.
  await page.goto("/products/stock-log");
  await hydrated(page);
  await expect(page.getByRole("button", { name: new RegExp(`^Week of ${older}`) })).toContainText("6 products · 61 on hand · 24 sold · 2 rows skipped");
  await expect(page.getByRole("button", { name: new RegExp(`^Week of ${week}`) })).toBeVisible();
});

test("the company sheet reads each store's number and last week's sales, and /company's Weekly logs shows store 1 sent", async () => {
  const page = people.admin.page;
  await openSheetOf(page, "LB-T101", "Everyday Crew Tee");
  const stock = stockSection(page);
  await expect(stock).toContainText("14 on hand · 6 sold last week · 2 stores · 1 without last week's log");
  const one = stock.getByRole("listitem").filter({ hasText: names.store1 }).first();
  const two = stock.getByRole("listitem").filter({ hasText: names.store2 }).first();
  await expect(one).toContainText("14 on hand");
  await expect(one).toContainText("Sold 6 last week");
  await expect(two).toContainText("No log yet");
  await expect(two).toContainText("No log last week");

  await page.goto("/company");
  await hydrated(page);
  await expect(section(page, "Weekly logs")).toContainText(`${week} · 1 of 2 stores sent`);
  await expect(rowOf(page, "Weekly logs", names.store1)).toContainText(/Sent \w{3} by manager1 · 27 sold/);
  await expect(rowOf(page, "Weekly logs", names.store2)).toContainText("Not sent");

  // The picker: the week before holds the .xlsx log; its row opens the lines, and the Not sent row is not a button.
  const logs = section(page, "Weekly logs");
  // Options read "Week of Nov 16"; the summary line reads the whole week, "Nov 16–22 · …".
  const previous = ((await logs.getByLabel("Week").locator("option").nth(1).textContent()) ?? "").trim().replace(/^Week of /, "");
  await logs.getByLabel("Week").selectOption({ index: 1 });
  await expect(logs).toContainText(new RegExp(`${previous}–[^·]+ · 1 of 2 stores sent`));
  await expect(rowOf(page, "Weekly logs", names.store2).getByRole("button")).toHaveCount(0);
  await rowOf(page, "Weekly logs", names.store1).getByRole("button").click();
  const lines = page.getByRole("dialog");
  await expect(lines).toContainText("Everyday Crew Tee");
  await expect(lines).toContainText("Slub Pocket Tee");
});

test("a Regional Manager sends to their region only: no All stores, no South, and 3 to North reaches store 1", async () => {
  const page = people.regional.page;
  await openSheetOf(page, "LB-T101", "Everyday Crew Tee");
  await expect(stockSection(page)).not.toContainText(names.store2);
  await stockSection(page).getByRole("button", { name: "Send stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Send Everyday Crew Tee" });
  const options = await dialog.getByLabel("Send to").locator("option").allTextContents();
  expect(options).toContain("North");
  expect(options).toContain(names.store1);
  for (const refused of ["All stores", "South", names.store2, "High", "Cold"]) expect(options).not.toContain(refused);
  await dialog.getByLabel("Send to").selectOption({ label: "North" });
  await dialog.getByLabel("Number for every store").fill("3");
  await dialog.getByRole("button", { name: "Send stock" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(stockSection(page).getByTestId("send-result")).toHaveText("Sent 3 to 1 store.");
  expect(await onHandAndLedger(names.store1, id["LB-T101"])).toEqual({ onHand: 17, ledger: 17 });
  expect((await onHandAndLedger(names.store2, id["LB-T101"])).onHand).toBeNull();
});

test("every number in both stores is the sum of its movements", async () => {
  expect(await ledgerDrift(names.store1)).toEqual([]);
  expect(await ledgerDrift(names.store2)).toEqual([]);
});
