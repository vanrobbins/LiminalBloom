// Run names and rack heights (0.7.1c spec §2, §4.1): rename a run, give a rack its own
// name or the run's, and a height the run shares. Split from frame-racks.spec.ts.

import { expect, hydrated, sizeOf, test } from "./fixtures";
import { seedFrameRun, seedLayout } from "./map-store";
import { seedCatalog } from "./product-store";

type Page = import("@playwright/test").Page;

test.beforeEach(async () => {
  await seedLayout();
  await seedCatalog();
});

const rackBox = async (page: Page, name: string) => (await page.locator(`[data-fixture-name="${name}"]`).boundingBox())!;

const selectRack = async (page: Page, name: string) => {
  const box = await rackBox(page, name);
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  if (sizeOf(test.info()) === "desktop") await page.mouse.click(at.x, at.y);
  else await page.touchscreen.tap(at.x, at.y);
  if (sizeOf(test.info()) === "phone") await page.getByRole("region", { name: "Selected" }).getByRole("button", { name: "Expand" }).click();
};

test("a run has its own name: renaming it renames its planogram, and a rack can go by the run", async ({ page }) => {
  await seedFrameRun();
  await page.goto("/layout/edit");
  await hydrated(page);
  await selectRack(page, "Frame A1");
  const field = page.getByRole("textbox", { name: "Run name" }).filter({ visible: true });
  await expect(field).toHaveValue("Frame A1");
  await field.fill("Window run");
  await field.press("Enter");
  await expect(page.getByText("Saved", { exact: true }).filter({ visible: true }).first()).toBeVisible();

  // A rack with a name of its own can go by the run again.
  await page.reload();
  await hydrated(page);
  await selectRack(page, "Frame A2");
  await page.getByRole("button", { name: "Use the run's name" }).filter({ visible: true }).click();
  await expect(page.locator('[data-fixture-name="Window run · 2"]')).toHaveCount(1);
  await expect(page.getByText("Saved", { exact: true }).filter({ visible: true }).first()).toBeVisible();

  await page.goto("/planograms");
  await expect(page.getByRole("link", { name: /Window run/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Frame A1/ })).toHaveCount(0);
});

test("a rack in a run can be given its own name, and goes back to the run's", async ({ page }) => {
  await seedFrameRun();
  await page.goto("/layout/edit");
  await hydrated(page);
  await selectRack(page, "Frame A2");
  await page.getByRole("button", { name: "Use the run's name" }).filter({ visible: true }).click();
  await expect(page.locator('[data-fixture-name="Frame A1 · 2"]')).toHaveCount(1);

  await page.getByRole("button", { name: "Give this rack its own name" }).filter({ visible: true }).click();
  const field = page.getByRole("textbox", { name: "Fixture name" }).filter({ visible: true });
  await field.fill("Tail rack");
  await field.press("Enter");
  await expect(page.locator('[data-fixture-name="Tail rack"]')).toHaveCount(1);
  await expect(page.getByText("Saved", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await page.reload();
  await hydrated(page);
  await expect(page.locator('[data-fixture-name="Tail rack"]')).toHaveCount(1);
});

test("a rack has a height that can't be cleared, and the run shares it", async ({ page }) => {
  await seedFrameRun();
  await page.goto("/layout/edit");
  await hydrated(page);
  await selectRack(page, "Frame A1");
  const feet = page.getByRole("textbox", { name: "Height, feet" }).filter({ visible: true });
  await expect(feet).toHaveValue("5");
  await expect(page.getByRole("button", { name: "Clear height" })).toHaveCount(0);
  await feet.fill("6");
  await feet.press("Enter");
  await expect(page.getByText("Saved", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await page.reload();
  await hydrated(page);
  await selectRack(page, "Frame A2");
  await expect(page.getByRole("textbox", { name: "Height, feet" }).filter({ visible: true })).toHaveValue("6");
});
