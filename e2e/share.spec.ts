// Public links and the member link (0.7.6 spec §8): a publisher makes a 7-day link, a signed-out browser opens it and
// sees the header, the grid, the key and the images through the link's own route; an image of a product that is not on
// the planogram and an unknown token get nothing; turning the link off ends it; a worker without the publish switch
// sees Copy link only; and the member link to another store shows the switch card. SHARE_GATE_SECRET is unset in e2e,
// so direct requests are allowed. Light only: nothing here compares colours.

import type { Browser, Page, TestInfo } from "@playwright/test";

import { expect, hydrated, sizeOf, switchStore, test } from "./fixtures";
import { resetLayout } from "./map-store";
import { actAs, type AdjustSeed } from "./quick-adjust-store";
import { SECOND_STORE } from "./test-account";
import { cleanShare, linkStates, removeSharePhoto, seedShareable } from "./share-store";

const ENDED = "This link has ended or was turned off. Ask the person who shared it for a new one.";
const UNKNOWN_TOKEN = "A".repeat(43);

let seed: AdjustSeed;
test.beforeEach(async () => {
  seed = await seedShareable();
});
test.afterEach(async () => {
  await actAs("store_manager");
  await cleanShare();
});
test.afterAll(async () => {
  await removeSharePhoto();
  await resetLayout();
});

/** A browser with no sign-in, sized like the project's. */
async function signedOut(browser: Browser, info: TestInfo) {
  const { viewport, hasTouch, isMobile, colorScheme, baseURL } = info.project.use;
  return browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, viewport, hasTouch, isMobile, colorScheme });
}

async function openShare(page: Page) {
  await page.goto(`/planograms/${seed.fixtureId}`);
  await hydrated(page);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Link for your team" })).toBeVisible();
}

/** Makes a 7-day link in the open sheet and returns its address. */
async function makeLink(page: Page): Promise<string> {
  await expect(page.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Make a public link" }).click();
  const fresh = page.locator("[data-new-link]");
  await expect(fresh).toContainText("Anyone with this link can see the published planogram until");
  return fresh.getByRole("textbox").inputValue();
}

test("a public link opens for someone signed out: header, grid, key, images, no app shell", async ({ page, browser }, info) => {
  await openShare(page);
  const url = await makeLink(page);
  expect(url).toMatch(/^https?:\/\/.+\/s\/[A-Za-z0-9_-]{43}$/);
  expect(await linkStates(seed.store)).toEqual(["active"]);

  const guest = await signedOut(browser, info);
  try {
    const view = await guest.newPage();
    const imageStatuses: number[] = [];
    view.on("response", (r) => {
      if (/\/s\/[^/]+\/images\/[0-9a-f-]{36}(\?|$)/.test(r.url())) imageStatuses.push(r.status());
    });
    await view.goto(url);
    await expect(view.locator("[data-print-root]")).toBeVisible();
    await expect(view.getByRole("heading", { level: 1 }).first()).toContainText("Table 1");
    await expect(view.getByRole("heading", { level: 1 }).first()).toContainText("Pioneer Place");
    await expect(view.locator("[data-print-lines]")).toContainText("Version 1");
    await expect(view.locator("[data-print-face]")).toHaveCount(1);
    await expect(view.locator("[data-print-key]")).toBeVisible();
    await expect(view.locator("[data-key-row]")).toHaveCount(1);
    await expect(view.locator("[data-print-hidden]").getByRole("button", { name: "Print" })).toBeVisible();
    // No app shell: no sidebar, no navigation, no content wrapper of the signed-in pages.
    await expect(view.locator("aside, #content")).toHaveCount(0);
    // The legal footer is a navigation too (0.8.10.5), but not app shell.
    await expect(view.getByRole("navigation").filter({ hasNot: view.getByRole("link", { name: "Privacy" }) })).toHaveCount(0);
    await expect.poll(() => imageStatuses.length, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(imageStatuses.every((s) => s === 200)).toBe(true);
  } finally {
    await guest.close();
  }
});

test("through a link an image of a product not on the planogram is a 404, and an unknown token shows the ended page", async ({ page, browser }, info) => {
  await openShare(page);
  const url = await makeLink(page);
  const token = url.split("/s/")[1];
  const guest = await signedOut(browser, info);
  try {
    expect((await guest.request.get(`/s/${token}/images/${seed.pantId}`)).status()).toBe(200);
    expect((await guest.request.get(`/s/${token}/images/${seed.slimId}`)).status()).toBe(404);
    expect((await guest.request.get(`/s/${UNKNOWN_TOKEN}/images/${seed.pantId}`)).status()).toBe(404);

    const view = await guest.newPage();
    await view.goto(`/s/${UNKNOWN_TOKEN}`);
    await expect(view.getByText(ENDED)).toBeVisible();
    await expect(view.locator("[data-print-root]")).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

test("turning a link off ends it for the next load and moves it under Ended links", async ({ page, browser }, info) => {
  await openShare(page);
  const url = await makeLink(page);
  const guest = await signedOut(browser, info);
  try {
    const view = await guest.newPage();
    await view.goto(url);
    await expect(view.locator("[data-print-root]")).toBeVisible();

    await page.getByRole("button", { name: "Turn off", exact: true }).click();
    const confirm = page.getByRole("group", { name: "Turn off this link" });
    await confirm.getByRole("button", { name: "Keep it" }).click();
    await expect(confirm).toBeHidden();
    expect(await linkStates(seed.store)).toEqual(["active"]);
    await page.getByRole("button", { name: "Turn off", exact: true }).click();
    await page.getByRole("group", { name: "Turn off this link" }).getByRole("button", { name: "Turn off", exact: true }).click();
    await expect(page.getByText("Ended links (1)")).toBeVisible();
    await expect(page.getByRole("list", { name: "Public links" })).toHaveCount(0);
    expect(await linkStates(seed.store)).toEqual(["off"]);

    await view.reload();
    await expect(view.getByText(ENDED)).toBeVisible();
    await expect(view.locator("[data-print-root]")).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

test("a worker without the publish switch sees Copy link only", async ({ page }) => {
  await actAs("vm_worker");
  await openShare(page);
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Table 1 address" })).toHaveValue(new RegExp(`/planograms/${seed.fixtureId}\\?store=${seed.store}$`));
  await expect(page.getByRole("button", { name: "Make a public link" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Public link" })).toHaveCount(0);
});

test("the member link to another store shows the switch card, and the switch opens the planogram", async ({ page }) => {
  await page.goto("/home");
  await switchStore(page, SECOND_STORE);
  await page.goto(`/planograms/${seed.fixtureId}?store=${seed.store}`);
  await expect(page.getByText("This planogram is in")).toBeVisible();
  await hydrated(page);
  await page.getByRole("button", { name: "Switch to Pioneer Place" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Table 1" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("This planogram is in")).toHaveCount(0);
});

test("on a phone, a product key row on the public link is under three lines tall", async ({ page, browser }, info) => {
  test.skip(sizeOf(info) !== "phone", "phone only");
  await openShare(page);
  const url = await makeLink(page);
  const guest = await signedOut(browser, info);
  try {
    const view = await guest.newPage();
    await view.goto(url);
    const row = view.locator("[data-key-row]").first();
    await expect(row).toBeVisible();
    // The row's text height (its box less the cell padding), against one line of its cell text (text-sm): the style and presentation line sits under the product name on a phone.
    const box = (await row.boundingBox())?.height ?? Infinity;
    const { lineHeight, padding } = await row.locator("td").first().evaluate((td) => {
      const s = getComputedStyle(td);
      return { lineHeight: parseFloat(s.lineHeight), padding: parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) };
    });
    expect(lineHeight).toBeGreaterThan(0);
    expect(box - padding).toBeLessThan(3 * lineHeight);
  } finally {
    await guest.close();
  }
});
