// Helpers for live-planogram.spec.ts: the planogram editor for two people at once, the tile positions on screen, and
// the pieces of the live screens (Also here, peer selection, the account menu's status picker, People's dots).

import type { Page } from "@playwright/test";

import { expect, hydrated, sizeOf, userMenuButton } from "./fixtures";

type Info = import("@playwright/test").TestInfo;

export const tile = (page: Page, product: string) => page.getByRole("button", { name: new RegExp(`^${product}, `) }).filter({ visible: true });
export const alsoHere = (page: Page) => page.locator("[data-also-here]");
const saved = (page: Page) => expect(page.locator("[data-draft-status]")).toHaveText("Saved");

export async function openTable(page: Page) {
  await page.goto("/planograms");
  await page.getByRole("link", { name: /Table 1/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Table 1" })).toBeVisible();
  await hydrated(page);
}

export async function startDraft(page: Page) {
  await page.getByRole("button", { name: "Start planogram" }).click();
  await expect(page.getByRole("button", { name: "Add product" })).toBeVisible();
  await expect(tile(page, "E2E High-Rise Pant")).toBeVisible();
}

/** Add places the tee at the first open spot. */
export async function addTee(page: Page) {
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByLabel("Find a product").fill("E2E Pocket");
  await page.getByRole("button", { name: /E2E Pocket Tee/ }).click();
  await saved(page);
  await expect(tile(page, "E2E Pocket Tee")).toBeVisible();
}

/** Types a number into the product panel (select the tile first, then the pencil) and leaves the field, which saves it. */
export async function editNumbers(page: Page, product: string, field: string, value: string) {
  const pencil = page.getByRole("button", { name: `Edit ${product}` });
  if (!(await pencil.isVisible())) await tile(page, product).click();
  await pencil.click();
  await page.getByLabel(field).fill(value);
  await page.getByLabel(field).press("Tab");
}

/** Like `change`, but for a case that must run alone or after any other: sends the first of `values` that is not what the field holds now. */
export async function changeToOther(page: Page, product: string, field: string, values: string[], info: Info) {
  const pencil = page.getByRole("button", { name: `Edit ${product}` });
  if (!(await pencil.isVisible())) await tile(page, product).click();
  await pencil.click();
  const input = page.getByLabel(field);
  const now = await input.inputValue();
  await input.fill(values.find((v) => Number(v) !== Number(now)) ?? values[0]);
  await input.press("Tab");
  await expect(page.locator("[data-panel-status]")).toHaveText("Saved");
  await saved(page);
  await closeSheet(page, product, info);
}

/** What a field holds now, read without changing it. */
export async function currentValue(page: Page, product: string, field: string, info: Info) {
  const pencil = page.getByRole("button", { name: `Edit ${product}` });
  if (!(await pencil.isVisible())) await tile(page, product).click();
  await pencil.click();
  const now = await page.getByLabel(field).inputValue();
  await closeSheet(page, product, info);
  return Number(now);
}

/** On a phone the edit sheet is a modal that hides the page behind it: close it. Elsewhere the panel stays beside the grid. */
export async function closeSheet(page: Page, product: string, info: Info) {
  if (sizeOf(info) !== "phone") return;
  const sheet = page.getByRole("dialog", { name: product });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
}

/** Changes one number of one product and waits until this screen has saved it. */
export async function change(page: Page, product: string, field: string, value: string, info: Info) {
  await editNumbers(page, product, field, value);
  await expect(page.locator("[data-panel-status]")).toHaveText("Saved");
  await saved(page);
  await closeSheet(page, product, info);
}

/** Where a tile is on its grid, in px from the grid's top left: the same on every screen of one size. */
export async function where(page: Page, product: string) {
  const t = await tile(page, product).boundingBox();
  const b = await page.locator("[data-block]").filter({ visible: true }).first().boundingBox();
  if (!t || !b) throw new Error(`no ${product}`);
  return { x: Math.round(t.x - b.x), y: Math.round(t.y - b.y) };
}

/** The page's own marker survives only while it is not reloaded or navigated. */
export const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { __live: number }).__live = 1));
export const marked = (page: Page) => page.evaluate(() => (window as unknown as { __live?: number }).__live === 1);

/** Sets the signed-in person's status from the account menu: the phone's sheet has the picker; tablet and desktop a Status submenu. */
export async function setStatus(page: Page, status: "Online" | "Away" | "Do not disturb", info: Info) {
  await userMenuButton(page).click();
  if (sizeOf(info) !== "phone") {
    await page.locator("[data-status-menu]").click();
    const item = page.getByRole("menuitemradio", { name: status });
    await item.click();
    await expect(item).toBeChecked();
  } else {
    const picker = page.locator("[data-status-picker]").filter({ visible: true });
    await picker.getByRole("button", { name: status }).click();
    await expect(picker.getByRole("button", { name: status })).toHaveAttribute("aria-pressed", "true");
  }
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}
