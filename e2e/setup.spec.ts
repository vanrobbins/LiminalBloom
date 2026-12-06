// Store setup (0.8.9 spec §8): a new Store Manager lands on /setup, skips and undoes, skips the rest behind a confirm, sees steps turn
// Done as the store fills in (read from data, not stored), resumes in a second browser, finishes each step through its own screen and the
// "Back to setup" bar; a VM Worker sees only the planogram step; a company owner's Add store lands here with the catalog step; the AI step
// is Optional (the E2E=1 fake). Light only, at every size. One account and store, serial; each test signs in on its own page.

import type { Page } from "@playwright/test";

import { clearAccounts, newEmail, otherDevice, PASSWORD, signInOnScreen } from "./account-store";
import { connectAi } from "./auto-build-store";
import { clearCompanies, signUpOwnerWithStore, signUpPlain } from "./company-store";
import { expect, hydrated, test } from "./fixtures";
import { CSV, toCheck } from "./import-store";
import { storeOf } from "./live-planogram-store";
import "./map-store"; // loads .env.local
import { relaxTwoFactor } from "./relax-two-factor";
import { publishFirst, seedMap, seedTable, setRole, skipCount } from "./setup-store";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial", timeout: 120_000 });

const email = newEmail();
const STORE = `Setup Store ${Math.random().toString(36).slice(2, 7)}`;
let store = "";
let tableId = "";

test.afterAll(async () => {
  await clearCompanies(); // the company owner and their stores first: a company restricts its owner's delete
  await clearAccounts();
});

const step = (page: Page, key: string) => page.locator(`li#${key}`);
const progress = (page: Page, text: string) => expect(page.getByText(text, { exact: true })).toBeVisible();
const hubCard = (page: Page) => page.getByRole("heading", { level: 2, name: "Set up the store" });
const bar = (page: Page) => page.getByRole("navigation", { name: "Store setup" });

/** Opens a step's fold when it is shut, so its buttons are on screen (one step is open at a time). */
async function expand(page: Page, key: string) {
  const header = step(page, key).locator("h3 button");
  await header.waitFor();
  if ((await header.getAttribute("aria-expanded")) === "false") await header.click();
  await expect(header).toHaveAttribute("aria-expanded", "true");
}
async function openSetup(page: Page) {
  await page.goto("/setup");
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: `Set up ${STORE}` })).toBeVisible();
}

test("a new store lands on /setup with its six steps; Skip and Undo skip move the count; the Hub card says the same", async ({ page }) => {
  await signUpPlain(page, email);
  await page.goto("/create-store");
  await page.getByLabel("Store name").fill(STORE);
  await page.getByRole("button", { name: "Create store" }).click();
  await page.waitForURL("**/setup");
  store = await storeOf(email);
  await relaxTwoFactor([email]);
  await page.goto("/setup");
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: `Set up ${STORE}` })).toBeVisible();
  await expect(page.getByText("Six steps to a working store.")).toBeVisible();
  await expect(page.locator("#content ol > li")).toHaveCount(6);
  await progress(page, "0 of 5 done");
  await expect(step(page, "map").getByRole("button", { name: "Skip for now" })).toBeVisible(); // the first step starts open
  await expect(step(page, "ai")).toContainText("Optional");
  // Fixtures wait on the map; the planogram on a fixture and a product.
  await expand(page, "fixtures");
  await expect(step(page, "fixtures")).toContainText("Draw the map first.");
  await expand(page, "planogram");
  await expect(step(page, "planogram")).toContainText("Needs a fixture and a product first.");

  await expand(page, "map");
  await step(page, "map").getByRole("button", { name: "Skip for now" }).click();
  await progress(page, "0 of 5 done · 1 skipped");
  await expect(step(page, "map")).toContainText("Skipped by Acct Tester");
  await page.goto("/home");
  await hydrated(page);
  await expect(hubCard(page)).toBeVisible();
  await expect(page.getByText("0 of 5 done · 1 skipped")).toBeVisible();

  await openSetup(page);
  await step(page, "map").getByRole("button", { name: "Undo skip" }).click();
  await progress(page, "0 of 5 done");
  expect(await skipCount(store)).toBe(0);
});

test("Skip the rest: Cancel has the focus and changes nothing; Confirm skips every step left and the Hub card goes", async ({ page }) => {
  await signInOnScreen(page, email, PASSWORD);
  await openSetup(page);
  await page.getByRole("button", { name: "Skip the rest" }).click();
  const dialog = page.getByRole("dialog", { name: "Skip the 5 steps left?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(await skipCount(store)).toBe(0);

  await page.getByRole("button", { name: "Skip the rest" }).click();
  await dialog.getByRole("button", { name: "Skip the rest" }).click();
  await expect(dialog).toBeHidden();
  await progress(page, "0 of 5 done · 5 skipped");
  expect(await skipCount(store)).toBe(5);
  await page.goto("/home");
  await hydrated(page);
  await expect(hubCard(page)).toHaveCount(0);
});

test("steps done after the seeding turn Done even when skipped (read from data); a second browser sees the same progress", async ({ page, browser }) => {
  await seedMap(store);
  tableId = await seedTable(store);
  await signInOnScreen(page, email, PASSWORD);
  await openSetup(page);
  await progress(page, "2 of 5 done · 3 skipped");
  await expect(step(page, "map")).toContainText("Done");
  await expect(step(page, "fixtures")).toContainText("Done · 1 fixture");
  await expect(step(page, "products")).toContainText("Skipped by Acct Tester");

  const other = await otherDevice(browser, page);
  try {
    await signInOnScreen(other.page, email, PASSWORD);
    await openSetup(other.page);
    await progress(other.page, "2 of 5 done · 3 skipped");
    await expect(step(other.page, "products")).toContainText("Skipped by Acct Tester");
    // Undo here, and the other browser's next load shows it.
    await step(page, "products").getByRole("button", { name: "Undo skip" }).click();
    await progress(page, "2 of 5 done · 2 skipped");
    await other.page.reload();
    await progress(other.page, "2 of 5 done · 2 skipped");
  } finally {
    await other.context.close();
  }
});

test("a VM Worker on the store sees only the planogram step, with none of the manager's steps", async ({ page }) => {
  await setRole(email, store, "vm_worker");
  try {
    await signInOnScreen(page, email, PASSWORD);
    await openSetup(page);
    await expect(page.getByText("One step to a working store.")).toBeVisible();
    await expect(page.locator("#content ol > li")).toHaveCount(1);
    await expect(step(page, "planogram")).toContainText("Publish the first planogram");
    await expect(step(page, "map")).toHaveCount(0);
    await expect(step(page, "team")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Skip the rest" })).toHaveCount(0); // one step left: nothing to skip in bulk
  } finally {
    await setRole(email, store, "store_manager");
  }
});

test("each step finishes on its own screen and the Back to setup bar returns; the card is gone when the last is done", async ({ page }) => {
  await signInOnScreen(page, email, PASSWORD);
  await openSetup(page);
  await page.goto("/home");
  await expect(hubCard(page)).toBeVisible();

  // Products: the spreadsheet import, then back.
  await openSetup(page);
  await expand(page, "products");
  await step(page, "products").getByRole("link", { name: "Import a spreadsheet" }).click();
  await expect(bar(page)).toBeVisible();
  await hydrated(page);
  await page.getByLabel("Product spreadsheet").setInputFiles(CSV);
  await expect(page.getByText("Step 2 of 4: Columns")).toBeVisible();
  await toCheck(page);
  await page.getByRole("button", { name: "Import 3 products" }).click();
  await expect(page.getByText("Imported 3 products.")).toBeVisible();
  await bar(page).getByRole("link", { name: "Back to setup" }).click();
  await page.waitForURL("**/setup");
  await expect(step(page, "products")).toContainText("Done");

  // Planogram: it names the table; publishing it (here by the database) turns it Done.
  await step(page, "planogram").getByRole("button", { name: "Undo skip" }).click();
  await expand(page, "planogram");
  await expect(step(page, "planogram").getByRole("link", { name: "Open Table 1" })).toHaveAttribute("href", `/planograms/${tableId}?setup=1`);
  await step(page, "planogram").getByRole("link", { name: "Open Table 1" }).click();
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole("link", { name: "Back to setup" }).click();
  await publishFirst(store, tableId);
  await openSetup(page);
  await expect(step(page, "planogram")).toContainText("Done");

  // Team: the Invite people action opens the invite dialog on the Store page.
  await step(page, "team").getByRole("button", { name: "Undo skip" }).click();
  await expand(page, "team");
  await step(page, "team").getByRole("link", { name: "Invite people" }).click();
  await expect(page.getByRole("dialog", { name: "Invite someone" })).toBeVisible();
  await page.getByLabel("Email").fill("setup.invitee@example.test");
  await page.getByRole("button", { name: "Create invite link" }).click();
  await expect(page.getByLabel("Invite link")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await bar(page).getByRole("link", { name: "Back to setup" }).click();
  await page.waitForURL("**/setup");
  await expect(step(page, "team")).toContainText("Done");
  await expect(page.getByText(`${STORE} is set up.`)).toBeVisible();
  await progress(page, "5 of 5 done");
  await page.goto("/home");
  await hydrated(page);
  await expect(hubCard(page)).toHaveCount(0);
});

test("the AI step is Optional, opens the AI connection with the bar, and reads Done once connected", async ({ page }) => {
  await signInOnScreen(page, email, PASSWORD);
  await openSetup(page);
  await expect(step(page, "ai")).toContainText("Optional");
  // Not counted: every required step is done and the store reads as set up.
  await expect(page.getByText(`${STORE} is set up.`)).toBeVisible();
  await expand(page, "ai");
  await step(page, "ai").getByRole("link", { name: "Connect AI" }).click();
  await expect(bar(page)).toBeVisible();
  await connectAi(page);
  await openSetup(page);
  await expect(step(page, "ai")).toContainText("Done");
});

test("a company owner's Add store lands on /setup with the catalog choice", async ({ page }) => {
  await signUpOwnerWithStore(page, newEmail(), "Setup Company Home", "Setup Co");
  await page.goto("/company");
  await hydrated(page);
  await page.getByRole("button", { name: "Add store" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Store name").fill("Setup Added Store");
  await dialog.getByLabel("Region").selectOption({ label: "North" });
  await dialog.getByRole("button", { name: "Add store" }).click();
  await page.waitForURL("**/setup");
  await expect(page.getByRole("heading", { level: 1, name: "Set up Setup Added Store" })).toBeVisible();
  await expand(page, "products");
  await expect(page.getByRole("link", { name: "Choose from the catalog" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Import a spreadsheet" })).toHaveCount(0);
});
