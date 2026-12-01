// The weekly stock log in a standalone store (0.7.4, S9; spec §8): the manager uploads a CSV for the seeded pant, the
// product sheet and history read it, the log screen lists it, and a second upload of the week replaces it. The file is
// made here (the pant's style number), so no company is needed.

import { expect, hydrated, test } from "./fixtures";
import { seedLayout } from "./map-store";
import { seedCatalog } from "./product-store";
import { clearLogs, openPreview, submitPreview } from "./stock-store";
import { HOME_STORE } from "./test-account";

const file = (onHand: number, sold: number) => ({ name: "week.csv", mimeType: "text/csv", buffer: Buffer.from(`Style,On Hand,Sold\nE2E-HRP-01,${onHand},${sold}\n`) });

test.beforeEach(async () => {
  await clearLogs(HOME_STORE);
  await seedLayout();
  await seedCatalog();
});
test.afterAll(async () => {
  await clearLogs(HOME_STORE);
});

test("an upload sets on hand and sold, shows in the sheet and history, and the same week again replaces it", async ({ page }) => {
  const week = await openPreview(page, file(7, 2));
  await expect(page.getByRole("dialog").locator("[data-log-totals]")).toHaveText("1 product · 7 on hand · 2 sold");
  expect(await submitPreview(page)).toBe(`Saved the log for ${week}: 1 line.`);
  await expect(page.locator("[data-this-week]")).toContainText("Sent by");
  await expect(page.getByRole("button", { name: new RegExp(`^Week of ${week}`) })).toContainText("1 product · 7 on hand · 2 sold");

  await page.goto("/products?q=E2E-HRP-01");
  await hydrated(page);
  const card = page.getByRole("main").getByRole("button", { name: /^E2E High-Rise Pant/ });
  await expect(card).toContainText("7 on hand");
  await card.click();
  await expect(page.locator("[data-stock-row]")).toContainText("7 on hand · sold 2 last week");

  await openPreview(page, file(9, 3));
  await expect(page.getByRole("dialog")).toContainText("Replaces the log");
  await submitPreview(page);
  await expect(page.getByRole("button", { name: new RegExp(`^Week of ${week}`) })).toContainText("1 product · 9 on hand · 3 sold");
  await expect(page.getByRole("button", { name: `Replaced: Week of ${week}` })).toBeVisible();
  await page.goto("/products?q=E2E-HRP-01");
  await hydrated(page);
  await expect(page.getByRole("main").getByRole("button", { name: /^E2E High-Rise Pant/ })).toContainText("9 on hand");
});
