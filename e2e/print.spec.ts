// Print (0.7.6 spec §8): the print pages in print media show no shell and no buttons, start every face after the first
// on a new page, list one key row per placement, and a zone print names the planograms that are not published.

import { expect, test } from "./fixtures";
import { resetLayout } from "./map-store";
import { publishRack, seedPrintable, type PrintSeed } from "./print-store";

let seed: PrintSeed;
test.beforeEach(async () => {
  seed = await seedPrintable();
});
test.afterAll(() => resetLayout());

test("one planogram: bar on screen, then in print no shell or buttons, a page per face, a key row per placement", async ({ page }) => {
  await publishRack(seed);
  await page.goto(`/print/planograms/${seed.rackId}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Rack 1");
  await expect(page.getByRole("button", { name: "Print", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Back to Rack 1/ })).toBeVisible();
  await expect(page.locator("[data-print-face]")).toHaveCount(2);
  await expect(page.locator("[data-key-row]")).toHaveCount(2);

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Print options" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Print", exact: true })).toBeHidden();
  await expect(page.locator("aside, #content")).toHaveCount(0);
  // One page break per face after the first, and the first face never breaks.
  await expect(page.locator("[data-print-break]")).toHaveCount(1);
  await expect(page.locator("[data-print-face]").first()).not.toHaveAttribute("data-print-break", /.*/);
  expect(await page.locator("[data-print-break]").evaluate((el) => getComputedStyle(el).breakBefore)).toBe("page");
  await expect(page.locator("[data-print-footer]")).toContainText("liminalbloom.app");
  // Paper is light even in a dark theme.
  const ink = await page.locator("h1").evaluate((el) => getComputedStyle(el).color);
  expect(ink).toMatch(/^(rgb|lab|oklch)/);
  expect(Number(/\(([\d.]+)/.exec(ink)?.[1])).toBeLessThan(50);
});

test("the key turns off with ?key=0 and the toggle keeps the rest of the address", async ({ page }) => {
  await page.goto(`/print/planograms/${seed.fixtureId}`);
  await expect(page.locator("[data-key-row]")).toHaveCount(1);
  await page.getByRole("link", { name: /^Product key on/ }).click();
  await expect(page).toHaveURL(/\?key=0$/);
  await expect(page.locator("[data-print-key]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Product key off/ })).toBeVisible();
});

test("a draft prints only for someone who may draft; ?version=K prints a past version", async ({ page }) => {
  await page.goto(`/print/planograms/${seed.fixtureId}?version=1`);
  await expect(page.locator("[data-print-lines]")).toContainText("Version 1 · past version");
  await page.goto(`/print/planograms/${seed.fixtureId}`);
  await expect(page.locator("[data-print-lines]")).toContainText(/Version 1 · published/);
  // No draft exists, so ?draft falls back to the published planogram.
  await page.goto(`/print/planograms/${seed.fixtureId}?draft`);
  await expect(page.locator("[data-print-lines]")).toContainText(/Version 1 · published/);
});

test("a zone prints its published planograms and names the ones that are not", async ({ page }) => {
  await page.goto(`/print/zones/${seed.zoneId}`);
  await expect(page.locator("[data-print-unpublished]")).toHaveText("Not published yet: Rack 1");
  await expect(page.locator("[data-print-planogram]")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Table 1");
  await publishRack(seed);
  await page.reload();
  await expect(page.locator("[data-print-unpublished]")).toHaveCount(0);
  await expect(page.locator("[data-print-planogram]")).toHaveCount(2);
  await page.emulateMedia({ media: "print" });
  // Table 1 has one face, Rack 1 two: three faces, a break before each but the first.
  await expect(page.locator("[data-print-break]")).toHaveCount(2);
});

test("Print on the planogram goes to its print page, with ?version=K when a past version is shown; Print zone goes to the zone page", async ({ page }) => {
  await page.goto(`/planograms/${seed.fixtureId}`);
  await page.getByRole("link", { name: "Print", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/print/planograms/${seed.fixtureId}$`));

  await page.goto(`/planograms/${seed.fixtureId}?version=1`);
  await page.getByRole("link", { name: "Print", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/print/planograms/${seed.fixtureId}\[?]version=1$`));

  await page.goto("/planograms");
  await page.getByRole("link", { name: "Print zone" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/print/zones/${seed.zoneId}$`));
});
