// Face-out layers (DECISIONS 11-09, 0.7.1c): a face-out product dragged partly onto another
// joins behind it and still shows and clicks where it shows; Alt+Up moves it
// forward; Search names the layer after publishing.

import { expect, hydrated, sizeOf, test } from "./fixtures";
import { seedFrameRun, seedLayout } from "./map-store";
import { seedCatalog } from "./product-store";

type Page = import("@playwright/test").Page;

test.beforeEach(async () => {
  await seedLayout();
  await seedCatalog();
});

const tile = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name}, `) }).filter({ visible: true });
const saved = (page: Page) => expect(page.locator("[data-draft-status]")).toHaveText("Saved");

async function add(page: Page, search: string, name: RegExp, edit: string, faceOut = true) {
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByLabel("Find a product").fill(search);
  await page.getByRole("button", { name }).click();
  await saved(page);
  // Added side-hung (nothing overlaps side-hung); only face-out product layers.
  if (!faceOut) return;
  await page.getByRole("button", { name: `Edit ${edit}` }).click();
  await page.getByRole("radio", { name: "Face-out" }).click();
  await saved(page);
  await page.getByRole("button", { name: "Close" }).click();
}

test("a tee dragged partly onto a pant hangs behind it, clicks where it shows, moves forward, and Search names the layer", async ({ page }, info) => {
  test.skip(sizeOf(info) !== "desktop", "The mouse drag is the desktop form; touch shares the same gesture code.");
  await seedFrameRun();
  await page.goto("/planograms");
  await page.getByRole("link", { name: /Frame A1/ }).click();
  await hydrated(page);
  await page.getByRole("button", { name: "Start planogram" }).click();
  await add(page, "E2E High", /E2E High-Rise Pant/, "E2E High-Rise Pant");
  await add(page, "E2E Pocket", /E2E Pocket Tee/, "E2E Pocket Tee");

  // The tee (added second, so selected) sits right of the pant; one half foot left overlaps it.
  const pant = tile(page, "E2E High-Rise Pant");
  const tee = tile(page, "E2E Pocket Tee");
  const pantBox = (await pant.boundingBox())!;
  const unit = (pantBox.width + 2) / 2;
  await tee.click();
  await expect(tee).toHaveAttribute("aria-pressed", "true");
  const teeBox = (await tee.boundingBox())!;
  const x = teeBox.x + teeBox.width / 2;
  const y = teeBox.y + teeBox.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - unit, y, { steps: 10 });
  await expect(page.getByText(/behind E2E High-Rise Pant/)).toBeVisible();
  await page.mouse.up();
  await saved(page);
  // The drop is held where it landed until its save is back; a key pressed before then would work from the old spot.
  await expect(tee).not.toHaveAttribute("data-held", "");
  await expect(tee).toHaveAttribute("data-rank", "1");
  await expect(pant).toHaveAttribute("data-rank", "0");

  // Select the pant from its card (the selected tee lies over it), then the tee by its badge, which shows in the offset strip.
  await page.locator("[data-card]").filter({ hasText: "E2E High-Rise Pant" }).click();
  await expect(pant).toHaveAttribute("aria-pressed", "true");
  // The pant's corner discs now cover the tee's badge, so click a point of the tee's own garment that the page's hit test gives the tee.
  const spot = await tee.evaluate((el) => {
    const r = el.getBoundingClientRect();
    for (let dx = r.width - 2; dx > 0; dx -= 2) {
      for (let dy = r.height / 2; dy < r.height; dy += 4) {
        const hit = document.elementFromPoint(r.left + dx, r.top + dy);
        if (hit && el.contains(hit)) return { x: r.left + dx, y: r.top + dy };
      }
    }
    return null;
  });
  expect(spot, "some part of the tee shows").not.toBeNull();
  await page.mouse.click(spot!.x, spot!.y);
  await expect(tee).toHaveAttribute("aria-pressed", "true");

  await page.keyboard.press("Alt+ArrowUp");
  await saved(page);
  await expect(tee).toHaveAttribute("data-rank", "0");
  await expect(pant).toHaveAttribute("data-rank", "1");
  // At the front now: the pencil opens its panel, where Move forward is spent and Move back isn't.
  await page.getByRole("button", { name: "Edit E2E Pocket Tee" }).click();
  await expect(page.getByRole("button", { name: "Move forward" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Move back" })).toBeEnabled();
  await expect(page.locator("[data-card]").filter({ hasText: "E2E High-Rise Pant" }).locator("[data-layer-words]")).toHaveText("2nd from front");

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByRole("button", { name: /^Publish to / }).click();
  await expect(page.getByText("Version 1 published", { exact: true })).toBeVisible();

  await page.goto("/products?q=E2E-HRP-01");
  await expect(page.getByRole("main").getByRole("list").first()).toContainText("2nd from front");
});

test("side-hung product may not overlap another; the same two face-out may", async ({ page }) => {
  await seedFrameRun();
  await page.goto("/planograms");
  await page.getByRole("link", { name: /Frame A1/ }).click();
  await hydrated(page);
  await page.getByRole("button", { name: "Start planogram" }).click();
  await add(page, "E2E High", /E2E High-Rise Pant/, "E2E High-Rise Pant", false);
  await add(page, "E2E Pocket", /E2E Pocket Tee/, "E2E Pocket Tee", false);

  // Both side-hung: half a foot over the pant is refused, with the reason.
  const field = page.getByLabel("From left (ft)");
  await page.getByRole("button", { name: "Edit E2E Pocket Tee" }).click();
  await field.fill("0.5");
  await field.press("Tab");
  await expect(page.getByText("Only face-out product can hang in front of other product").first()).toBeVisible();

  // Face-out, the same move is allowed and the tee goes behind.
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: /^E2E High-Rise Pant, / }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Edit E2E High-Rise Pant" }).click();
  await page.getByRole("radio", { name: "Face-out" }).click();
  await saved(page);
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: /^E2E Pocket Tee, / }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Edit E2E Pocket Tee" }).click();
  await page.getByRole("radio", { name: "Face-out" }).click();
  await saved(page);
  await field.fill("0.5");
  await field.press("Tab");
  await saved(page);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Only face-out product can hang in front of other product")).toHaveCount(0);
  await expect(tile(page, "E2E Pocket Tee")).toHaveAttribute("data-layered", "");
});
