// The company-wide roles flow (0.7.1d, D8; spec 7): the owner adds Educator on /company/roles and it shows locked in
// both stores, a permission changed there reaches both, deleting it moves the person who held it, and a regional
// manager only reads. Two stores (North, South), an owner, a person of South and a regional manager; each is a browser.

import type { BrowserContext, Page } from "@playwright/test";

import { addRegionAndStore, clearCompanies, grantCompanyRole, joinStore, newEmail, newGuest, signUpOwnerWithStore, signUpPlain } from "./company-store";
import { roleHeld } from "./company-wide-store";
import { expect, hydrated, switchStore, test } from "./fixtures";
import { actionsOf, box, narrow, openRoles, reveal, reviewAndSave } from "./roles-page";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

const suffix = Math.random().toString(36).slice(2, 8);
const NORTH = `Wide North ${suffix}`;
const SOUTH = `Wide South ${suffix}`;
const COMPANY = `Wide Co ${suffix}`;
const emails = { owner: newEmail(), regional: newEmail(), staff: newEmail() };
const people: Record<string, { context: BrowserContext; page: Page }> = {};

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  for (const key of Object.keys(emails)) people[key] = await newGuest(browser, testInfo);
  await signUpOwnerWithStore(people.owner.page, emails.owner, NORTH, COMPANY);
  await addRegionAndStore(people.owner.page, "South", SOUTH);
  await signUpPlain(people.regional.page, emails.regional, "Reg Manager");
  await signUpPlain(people.staff.page, emails.staff, "Edu Cator");
  await grantCompanyRole(emails.regional, emails.owner, "regional_manager", "North");
  await joinStore(emails.staff, SOUTH, "sales_associate");
});
test.afterAll(async () => {
  for (const { context } of Object.values(people)) await context?.close();
  await clearCompanies();
});

async function openWide(page: Page) {
  await page.goto("/company/roles");
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: "Company-wide roles" })).toBeVisible();
}

/** The store roles screen shows Educator as the company's: its line, disabled cells, no way to edit it. */
async function expectLocked(page: Page) {
  await openRoles(page);
  await reveal(page, "Educator");
  await expect(page.getByText(`Set by ${COMPANY}`).filter({ visible: true })).toHaveCount(1);
  await expect(box(page, "Mark sold out", "Educator")).toBeDisabled();
  await expect(box(page, "Run sales", "Educator")).toBeDisabled();
  // A copy has no menu on a table; on a phone its fold has no action buttons.
  const actions = narrow(page) ? await actionsOf(page, "Educator") : [];
  if (!narrow(page)) await expect(page.getByRole("button", { name: "More for Educator" })).toHaveCount(0);
  for (const edit of ["Rename", "Delete", "Reset to default", "Require two-factor"]) expect(actions).not.toContain(edit);
}

test("the owner adds Educator below Visual Merchandising Worker and both stores show it locked", async () => {
  const { page } = people.owner;
  await openWide(page);
  await page.getByRole("button", { name: "Add role" }).click();
  const dialog = page.getByRole("dialog", { name: "New role" });
  await expect(dialog.getByLabel("Place it")).toHaveValue(/.+/);
  await dialog.getByLabel("Name").fill("Educator");
  await dialog.getByLabel("Place it").selectOption({ label: "Below Visual Merchandising Worker" });
  // Above Sales Associate, it holds what that role holds.
  await dialog.getByRole("checkbox", { name: "Mark sold out" }).check();
  await dialog.getByRole("button", { name: "Add role" }).click();
  await expect(dialog).toBeHidden();
  await reveal(page, "Educator");
  await expect(box(page, "Mark sold out", "Educator")).toBeChecked();

  // The owner is on South (the store they added last), then North.
  await expectLocked(page);
  await switchStore(page, NORTH);
  await expectLocked(page);
});

test("a permission changed on the company screen reaches both stores", async () => {
  const { page } = people.owner;
  await openWide(page);
  await reveal(page, "Educator");
  await box(page, "Run sales", "Educator").check();
  const review = await reviewAndSave(page, /./);
  await expect(review.getByText("In all 2 stores.")).toBeVisible();
  await review.getByRole("button", { name: "Save changes" }).click();
  await expect(review).toBeHidden();
  for (const store of [SOUTH, NORTH]) {
    await switchStore(page, store);
    await openRoles(page);
    await reveal(page, "Educator");
    await expect(box(page, "Run sales", "Educator")).toBeChecked();
    await expect(box(page, "Run sales", "Educator")).toBeDisabled();
  }
});

test("deleting Educator moves the person who holds it, counted per store", async () => {
  const { page } = people.owner;
  // The copy is offered on the Store panel and accepted there, like any role.
  await switchStore(page, SOUTH);
  await page.goto("/store");
  await hydrated(page);
  await page.getByRole("button", { name: "Change role for Edu Cator" }).click();
  const change = page.getByRole("dialog", { name: "Change Edu Cator's role" });
  await expect(change.getByRole("combobox", { name: "Role" }).locator("option")).toContainText(["Educator"]);
  await change.getByRole("combobox", { name: "Role" }).selectOption({ label: "Educator" });
  await change.getByRole("button", { name: "Save role" }).click();
  await expect(change).toBeHidden();
  expect(await roleHeld(emails.staff, SOUTH)).toBe("Educator");
  await openWide(page);
  await reveal(page, "Educator");
  const open = narrow(page) ? page.getByRole("button", { name: "Delete Educator" }) : null;
  if (open) await open.click();
  else {
    await page.getByRole("button", { name: "More for Educator" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
  }
  const dialog = page.getByRole("dialog", { name: "Delete Educator?" });
  await expect(dialog.getByText(`${SOUTH} · 1`)).toBeVisible();
  await dialog.getByLabel("Move them to").selectOption({ label: "Sales Associate (each store's own)" });
  await dialog.getByRole("button", { name: /Move 1 person and delete/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("checkbox", { name: /for Educator/ })).toHaveCount(0);
  expect(await roleHeld(emails.staff, SOUTH)).toBe("Sales Associate");
});

test("a regional manager reads the company-wide roles and cannot change them", async () => {
  const { page } = people.regional;
  await openWide(page);
  await expect(page.getByRole("button", { name: "Add role" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^More for / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review and save" })).toHaveCount(0);
});
