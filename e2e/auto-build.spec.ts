// AI Auto-Build (0.8.8 spec §8): a Store Manager in a store of its own, AI connected with the fake provider's good key (E2E=1, AI_ENABLED=1;
// the fake lays products first-fit, leaves the last one off the edge, adds one suggestion that matches nothing, and answers prose for
// "#junk"). Fill on a table set from the empty box, Leave out, Accept, Undo, Rearrange on a frame run, Discard, an unreadable reply, the
// not-connected pointer, the daily limit, a VM Worker's build sent for review, and a second device that sees the accepted draft live.
// Light only, at every size.

import type { Page } from "@playwright/test";

import { clearAccounts, newEmail, otherDevice, PASSWORD, signInOnScreen, signUpWithStore } from "./account-store";
import { buildLog, connectAi, PRODUCTS, seedAutoBuildStore, setDailyCap, type AutoBuildSeed } from "./auto-build-store";
import { expect, hydrated, test } from "./fixtures";
import { storeOf } from "./live-planogram-store";
import { requestCount } from "./ai-store";
import "./map-store"; // loads .env.local
import { becomeRole, reviewStates } from "./review-store";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial", timeout: 120_000 });

const email = newEmail();
let seed: AutoBuildSeed;
const RUN = "ABX Frames";

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL, viewport: testInfo.project.use.viewport ?? undefined, hasTouch: testInfo.project.use.hasTouch, isMobile: testInfo.project.use.isMobile });
  const page = await context.newPage();
  await signUpWithStore(page, email, `Auto Build ${Math.random().toString(36).slice(2, 7)}`);
  seed = await seedAutoBuildStore(await storeOf(email));
  await context.close();
});
test.afterAll(async () => {
  await clearAccounts();
});

// Each test signs in as the store's person on its own page: the storage state is empty on purpose, so the account is this spec's.
test.beforeEach(async ({ page }) => {
  await signInOnScreen(page, email, PASSWORD);
});

const sheet = (page: Page) => page.getByRole("dialog", { name: "Auto-Build" });
const bar = (page: Page) => page.locator("[data-proposal-bar]");
const build = (page: Page) => sheet(page).getByRole("button", { name: "Build", exact: true });
const placed = async (page: Page) => Number(/(\d+) placed/.exec(await bar(page).innerText())?.[1]);

async function open(page: Page, name: string) {
  await page.goto("/planograms");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await hydrated(page);
}
async function pick(page: Page, names: readonly string[]) {
  await sheet(page).getByLabel("Find products").fill("ABX");
  for (const name of names) await sheet(page).getByRole("button", { name: new RegExp(`^${name}`) }).click();
}
async function guide(page: Page, text: string) {
  await sheet(page).getByLabel("Guidance").fill(text);
}

test("not connected: the sheet opens with the pointer and Build is disabled", async ({ page }) => {
  await open(page, seed.setName);
  await page.getByRole("button", { name: "Auto-Build" }).click();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByRole("link", { name: "Connect AI on the Store page." })).toHaveAttribute("href", "/store#ai");
  await expect(build(page)).toHaveAttribute("aria-disabled", "true");
  expect(await buildLog(seed.store)).toEqual([]);
});

test("Fill from the empty box: the proposal, its left out list, Leave out, Accept, then Undo", async ({ page }) => {
  await connectAi(page);
  await open(page, seed.setName);
  await expect(page.locator("[data-empty]")).toBeVisible();
  await page.getByRole("button", { name: "Auto-Build" }).click();
  await pick(page, PRODUCTS);
  await expect(sheet(page).getByText("6 products")).toBeVisible();
  await expect(sheet(page).getByText(/\d+ of \d+ left today/)).toHaveCount(0);
  await build(page).click();

  // The proposal is on the canvas, dashed and "New"; nothing is saved.
  await expect(bar(page)).toBeVisible({ timeout: 30_000 });
  await expect(bar(page)).toContainText("Not saved until you accept.");
  await expect(bar(page)).toContainText("Laid out left to right.");
  const count = await placed(page);
  expect(count).toBeGreaterThan(1);
  await expect(page.locator("[data-proposed]")).toHaveCount(count);
  await expect(page.getByRole("button", { name: "Add product" })).toHaveCount(0);

  // The last product went off the edge: it is the one left out, with its reason; the unmatched suggestion is one line.
  await bar(page).getByRole("button", { name: "1 left out" }).click();
  const list = page.getByRole("dialog", { name: "Left out" });
  await expect(list).toContainText(PRODUCTS[5]);
  await expect(list).toContainText("Off the edge of the face");
  await expect(list).toContainText("1 suggestion that didn't match");
  await page.keyboard.press("Escape");

  // Leave out one tile.
  await page.locator("[data-proposed]").first().click();
  await bar(page).getByRole("button", { name: /^Leave out/ }).click();
  await expect(bar(page)).toContainText(`${count - 1} placed`);
  await expect(bar(page).getByRole("button", { name: "2 left out" })).toBeVisible();

  // Accept: ordinary draft tiles, the toast offers Undo.
  await bar(page).getByRole("button", { name: "Accept" }).click();
  await expect(page.getByText(`Auto-Build placed ${count - 1} products`, { exact: true })).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator("[data-proposed]")).toHaveCount(0);
  await expect(page.locator("[data-placement]")).toHaveCount(count - 1);
  await page.reload();
  await hydrated(page);
  await expect(page.locator("[data-placement]")).toHaveCount(count - 1);
  expect(await buildLog(seed.store)).toEqual(["ok"]);

  // Build again over the accepted draft, accept, then Undo from the toast: the tiles it added are gone, the earlier ones stay.
  await page.getByRole("button", { name: "Auto-Build" }).click();
  await pick(page, PRODUCTS);
  await expect(sheet(page).getByText("6 products")).toBeVisible();
  await guide(page, "Sale at the front.");
  await build(page).click();
  await expect(bar(page)).toBeVisible({ timeout: 30_000 });
  const added = await placed(page);
  await bar(page).getByRole("button", { name: "Accept" }).click();
  await expect(page.locator("[data-placement]")).toHaveCount(count - 1 + added);
  await page.locator('[data-radix-toast-announce-alt="Undo"]').click();
  await expect(page.getByText("Auto-Build undone", { exact: true })).toBeVisible();
  await expect(page.locator("[data-placement]")).toHaveCount(count - 1);
});

test("Rearrange on a frame run replaces the hung tiles with hung tiles", async ({ page }) => {
  await open(page, RUN);
  await page.getByRole("button", { name: "Start planogram" }).click();
  await expect(page.locator("[data-placement]")).toHaveCount(2);
  await page.getByRole("button", { name: "Auto-Build" }).click();
  await sheet(page).getByRole("button", { name: "Rearrange" }).click();
  // The two on the faces are picked once; the rest are searched.
  await expect(sheet(page).getByText("2 products")).toBeVisible();
  await pick(page, PRODUCTS.slice(2));
  await expect(sheet(page).getByText("6 products")).toBeVisible();
  await build(page).click();
  await expect(bar(page)).toBeVisible({ timeout: 30_000 });
  const count = await placed(page);
  // Rearrange hides the faces' old tiles; none is dimmed.
  await expect(page.locator("[data-placement]")).toHaveCount(count);
  await expect(page.locator("[data-dimmed]")).toHaveCount(0);
  await bar(page).getByRole("button", { name: "Accept" }).click();
  await expect(page.getByText(/^Auto-Build placed \d+ products$/)).toBeVisible();
  await expect(page.locator("[data-placement]")).toHaveCount(count);
  await expect(page.locator('[data-placement][aria-label*="Folded"]')).toHaveCount(0);
  await expect(page.locator('[data-placement][aria-label*="Side-hung"]')).toHaveCount(count);
});

test("Discard leaves the draft as it was, and the request stays logged", async ({ page }) => {
  await open(page, RUN);
  const before = await page.locator("[data-placement]").count();
  const logged = (await buildLog(seed.store)).length;
  await page.getByRole("button", { name: "Auto-Build" }).click();
  await sheet(page).getByRole("button", { name: "Add what's on these faces" }).click();
  await pick(page, [PRODUCTS[2], PRODUCTS[3]]);
  await build(page).click();
  await expect(bar(page)).toBeVisible({ timeout: 30_000 });
  await bar(page).getByRole("button", { name: "Discard" }).click();
  const confirm = page.getByRole("dialog", { name: "Discard this Auto-Build?" });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Discard" }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator("[data-placement]")).toHaveCount(before);
  await page.reload();
  await hydrated(page);
  await expect(page.locator("[data-placement]")).toHaveCount(before);
  expect((await buildLog(seed.store)).length).toBe(logged + 1);
});

test("an unreadable reply says so in words and places nothing", async ({ page }) => {
  await open(page, RUN);
  await page.getByRole("button", { name: "Auto-Build" }).click();
  await sheet(page).getByRole("button", { name: "Add what's on these faces" }).click();
  await guide(page, "#junk");
  await build(page).click();
  await expect(sheet(page).getByRole("alert")).toHaveText("Auto-Build didn't return a layout. Try again.");
  await expect(bar(page)).toHaveCount(0);
});

test("the daily limit: the next Build says so", async ({ page }) => {
  const store = seed.store;
  await setDailyCap(store, (await requestCount(store)) + 1);
  await open(page, RUN);
  await page.getByRole("button", { name: "Auto-Build" }).click();
  await sheet(page).getByRole("button", { name: "Add what's on these faces" }).click();
  await expect(sheet(page).getByText(/^1 of \d+ left today$/)).toBeVisible();
  await build(page).click();
  await expect(bar(page)).toBeVisible({ timeout: 30_000 });
  await bar(page).getByRole("button", { name: "Discard" }).click();
  await page.getByRole("dialog", { name: "Discard this Auto-Build?" }).getByRole("button", { name: "Discard" }).click();
  await page.getByRole("button", { name: "Auto-Build" }).click();
  await expect(sheet(page).getByText(/You've used today's \d+ AI requests\. More tomorrow\./)).toBeVisible();
  await expect(build(page)).toHaveAttribute("aria-disabled", "true");
  await setDailyCap(store, null);
});

test.describe("a second device", () => {
  test.skip(!process.env.REALTIME_SIGNING_KEY || !process.env.NEXT_PUBLIC_REALTIME_HOST, "Needs the development realtime Worker (REALTIME_SIGNING_KEY, NEXT_PUBLIC_REALTIME_HOST).");

  test("sees the accepted draft live", async ({ page, browser }) => {
    await open(page, seed.setName);
    const other = await otherDevice(browser, page);
    try {
      await signInOnScreen(other.page, email, PASSWORD);
      await open(other.page, seed.setName);
      const before = await other.page.locator("[data-placement]").count();
      await page.getByRole("button", { name: "Auto-Build" }).click();
      await sheet(page).getByRole("button", { name: "Add what's on these faces" }).click();
      await pick(page, PRODUCTS.slice(0, 3));
      await build(page).click();
      await expect(bar(page)).toBeVisible({ timeout: 30_000 });
      const count = await placed(page);
      await bar(page).getByRole("button", { name: "Accept" }).click();
      await expect(other.page.locator("[data-placement]")).toHaveCount(before + count, { timeout: 15_000 });
    } finally {
      await other.context.close();
    }
  });
});

test("a VM Worker builds, accepts and sends the draft for review", async ({ page }) => {
  await becomeRole(email, seed.store, "vm_worker");
  await open(page, RUN);
  await page.getByRole("button", { name: "Auto-Build" }).click();
  await sheet(page).getByRole("button", { name: "Add what's on these faces" }).click();
  await build(page).click();
  await expect(bar(page)).toBeVisible({ timeout: 30_000 });
  await bar(page).getByRole("button", { name: "Accept" }).click();
  await expect(bar(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Send for review" }).click();
  const dialog = page.getByRole("dialog", { name: "Send for review?" });
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(await reviewStates(seed.store)).toContain("planogram:waiting");
  // Waiting for review: no entry.
  await expect(page.getByRole("button", { name: "Auto-Build" })).toHaveCount(0);
});
