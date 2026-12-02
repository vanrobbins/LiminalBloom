// The desktop builder's extras (0.7.8 spec §4), desktop only: the products panel (Enter places, a click arms and a
// click on an open spot places there, Escape lets go), the right-click menus on a tile and on an empty spot, and the
// shortcut keys (A, Ctrl+D, [ and ], ?, Ctrl+Y). A published planogram gets none of it. Phones and tablets keep the
// builder as it was (builder.spec.ts).

import { expect, hydrated, sizeOf, test } from "./fixtures";
import { clearAccounts, newEmail, signUpWithStore } from "./account-store";
import { seedLiveStore } from "./live-planogram-store";
import { seedLayout, seedRack, sql } from "./map-store";
import { seedCatalog } from "./product-store";

type Page = import("@playwright/test").Page;

const TEE = "E2E Pocket Tee";
const PANT = "E2E High-Rise Pant";

test.beforeEach(async ({ page }, info) => {
  test.skip(sizeOf(info) !== "desktop", "Desktop extras need a fine pointer at 1024 px or wider.");
  await seedLayout();
  await seedCatalog();
  await showLibrary(page, "shown");
});

/** Sets the panel's remembered choice before the page loads. */
async function showLibrary(page: Page, choice: "shown" | "hidden") {
  await page.addInitScript((value) => localStorage.setItem("lb.builder.library", value), choice);
}

const tiles = (page: Page, product: string) => page.getByRole("button", { name: new RegExp(`^${product}, `) }).filter({ visible: true });
const saved = (page: Page) => expect(page.locator("[data-draft-status]")).toHaveText("Saved");
const library = (page: Page) => page.getByRole("complementary", { name: "Products" });
const row = (page: Page, product: string) => library(page).getByRole("button", { name: new RegExp(product) });
const block = (page: Page) => page.locator("[data-block]").first();

async function openTable(page: Page, id?: string) {
  await page.goto(id ? `/planograms/${id}` : "/planograms");
  if (!id) await page.getByRole("link", { name: /Table 1/ }).click();
  await hydrated(page);
}

async function startDraft(page: Page) {
  await page.getByRole("button", { name: "Start planogram" }).click();
  await expect(tiles(page, PANT)).toBeVisible();
}

/** A point on the face where nothing is placed: column 7 of 12: it fits a tee, and it is not the first open spot (column 4). */
async function emptySpot(page: Page) {
  const box = await block(page).boundingBox();
  if (!box) throw new Error("no grid");
  return { box, position: { x: box.width * 0.625, y: box.height * 0.5 } };
}

test("the panel lists the products; Enter on a row places it at the first open spot", async ({ page }) => {
  await openTable(page);
  await startDraft(page);
  await expect(library(page)).toBeVisible();
  await row(page, TEE).focus();
  await page.keyboard.press("Enter");
  await saved(page);
  await expect(tiles(page, TEE)).toHaveCount(1);
  await expect(row(page, TEE)).toHaveAttribute("aria-pressed", "false");
});

test("a double-click on a row places it too", async ({ page }) => {
  await openTable(page);
  await startDraft(page);
  await row(page, TEE).dblclick();
  await saved(page);
  await expect(tiles(page, TEE)).toHaveCount(1);
});

test("a click arms the product, a click on an open spot places it there, and Escape lets go", async ({ page }) => {
  await openTable(page);
  await startDraft(page);
  await row(page, TEE).click();
  await expect(row(page, TEE)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(`Click an open spot for ${TEE} · Esc to cancel`).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row(page, TEE)).toHaveAttribute("aria-pressed", "false");

  await row(page, TEE).click();
  const { box, position } = await emptySpot(page);
  await block(page).click({ position });
  await saved(page);
  const tee = await tiles(page, TEE).boundingBox();
  // The first open spot is right beside the pant; the click was on the far right.
  expect(tee && tee.x).toBeGreaterThan(box.x + box.width * 0.5);
  // One at a time: it disarms after placing.
  await expect(row(page, TEE)).toHaveAttribute("aria-pressed", "false");
});

test("right-click a tile: Duplicate makes a second, Undo takes it back; Remove deletes it", async ({ page }) => {
  await openTable(page);
  await startDraft(page);
  await tiles(page, PANT).click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Duplicate/ }).click();
  await saved(page);
  await expect(tiles(page, PANT)).toHaveCount(2);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(tiles(page, PANT)).toHaveCount(1);
  await saved(page);

  await tiles(page, PANT).click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Remove/ }).click();
  await saved(page);
  await expect(tiles(page, PANT)).toHaveCount(0);
});

test("right-click an open spot: Add product here, and Place the armed product here", async ({ page }) => {
  await openTable(page);
  await startDraft(page);
  const { position } = await emptySpot(page);
  await block(page).click({ button: "right", position });
  await expect(page.getByRole("menuitem", { name: "Add product here" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /^Place / })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await row(page, TEE).click();
  await block(page).click({ button: "right", position });
  await page.getByRole("menuitem", { name: `Place ${TEE} here` }).click();
  await saved(page);
  await expect(tiles(page, TEE)).toHaveCount(1);
});

test("right-click an open spot: Add product here, then Enter on a row places at that spot", async ({ page }) => {
  await openTable(page);
  await startDraft(page);
  const { box, position } = await emptySpot(page);
  await block(page).click({ button: "right", position });
  await page.getByRole("menuitem", { name: "Add product here" }).click();
  await expect(page.getByLabel("Find a product")).toBeFocused();
  await row(page, TEE).focus();
  await page.keyboard.press("Enter");
  await saved(page);
  const tee = await tiles(page, TEE).boundingBox();
  expect(tee && tee.x).toBeGreaterThan(box.x + box.width * 0.5);
});

test("Ctrl+D duplicates, Ctrl+Z then Ctrl+Y undo and redo, A focuses the panel's search, ? opens the shortcuts", async ({ page }) => {
  await openTable(page);
  await startDraft(page);
  await tiles(page, PANT).click();
  await page.keyboard.press("Control+d");
  await saved(page);
  await expect(tiles(page, PANT)).toHaveCount(2);
  await page.keyboard.press("Control+z");
  await expect(tiles(page, PANT)).toHaveCount(1);
  await saved(page);
  await page.keyboard.press("Control+y");
  await expect(tiles(page, PANT)).toHaveCount(2);
  await saved(page);

  await page.keyboard.press("Escape");
  await page.keyboard.press("a");
  await expect(library(page).getByRole("searchbox", { name: "Find a product" })).toBeFocused();
  await library(page).getByRole("searchbox").blur();

  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Ctrl + D");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("with the panel hidden, A opens the Add dialog; Show and Hide products bring it back and put it away", async ({ page }) => {
  await showLibrary(page, "hidden");
  await openTable(page);
  await startDraft(page);
  await expect(library(page)).toHaveCount(0);
  await page.keyboard.press("a");
  await expect(page.getByLabel("Find a product")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Show products" }).click();
  await expect(library(page)).toBeVisible();
  await library(page).getByRole("button", { name: "Hide products" }).click();
  await expect(library(page)).toHaveCount(0);
});

test("[ and ] step through a rack's faces", async ({ page }) => {
  const { rackId } = await seedRack();
  await openTable(page, rackId);
  await page.getByRole("button", { name: "Start planogram" }).click();
  await expect(page.getByRole("button", { name: "Add product" })).toBeVisible();
  const front = page.getByRole("region", { name: /Rack 1, Front/ });
  await expect(front).toBeVisible();
  await page.keyboard.press("]");
  await expect(page.getByRole("region", { name: /Rack 1, Back/ })).toBeVisible();
  await page.keyboard.press("[");
  await expect(front).toBeVisible();
});

test.describe("read-only", () => {
  // The role changes under the open page, so a request already on its way (the live room) is refused with a 403.
  test.use({ storageState: { cookies: [], origins: [] }, allowedConsoleError: /403/ });
  test.setTimeout(90_000);
  test.afterEach(clearAccounts);

  test("someone who cannot draft gets no panel, no menus and no shortcuts", async ({ page }) => {
    const email = newEmail();
    await signUpWithStore(page, email, "Read Only Store");
    const db = sql();
    const [member] = await db`select m.organization_id as store, m.user_id as person from member m join "user" u on u.id = m.user_id where u.email = ${email}`;
    await seedLiveStore(String(member.store));
    // The manager publishes version 1; then the same person is made a Sales Associate, who can only read it.
    await openTable(page);
    await startDraft(page);
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await page.getByRole("button", { name: /^Publish to / }).click();
    await expect(page.getByText("Version 1 published", { exact: true })).toBeVisible();
    await db`update member set role_id = (select id from role_definitions where store_id = ${member.store} and builtin = 'sales_associate') where organization_id = ${member.store} and user_id = ${member.person}`;
    await page.reload();
    await hydrated(page);
    await expect(tiles(page, PANT)).toBeVisible();
    await expect(library(page)).toHaveCount(0);
    await tiles(page, PANT).click({ button: "right" });
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("a");
    await page.keyboard.press("?");
    await page.keyboard.press("Control+d");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(tiles(page, PANT)).toHaveCount(1);
  });
});
