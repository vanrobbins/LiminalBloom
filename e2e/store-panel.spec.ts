// The Store panel at /store per role (0.7.0.7, spec section 4): the details, the Roles link, Invite and
// the people, each shown by the switches the role holds, and the old /people and /roles URLs. Each role is
// signed in as its own account in the shared role store (auth.setup.ts); nothing here is saved, so
// workers share it. Renaming the store is still proved on a disposable account (account.spec.ts).

import type { Page } from "@playwright/test";

import { clearAccounts, newEmail, signUpWithStore } from "./account-store";
import { everyEmail, expectEveryoneListed, expectRefused, inviteButton, invitationRow, mainNav, mainText, openPeople, rolesLink } from "./access-page";
import { expect, hydrated, test } from "./fixtures";
import { sql } from "./map-store";
import { ROLE_STORE } from "./test-account";

const storeTab = (page: Page) => mainNav(page).getByRole("link", { name: "Store" });
const nameField = (page: Page) => page.getByRole("textbox", { name: "Store name" });
const zoneButton = (page: Page) => page.getByRole("button", { name: /^Time zone/ });
const keyCard = (page: Page) => page.getByRole("region", { name: "Encryption key" });
const cantChange = (page: Page) => page.getByText("Your role can't change these.");

/** The Store tab is current, and the people and their groups are listed, whatever the role. */
async function expectCommon(page: Page) {
  await openPeople(page);
  await expect(storeTab(page)).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 2, name: "Store details" })).toBeVisible();
  await expectEveryoneListed(page);
}

/** What a role without store.settings reads: the name and time zone as text, one line saying why. */
async function expectReadOnlyDetails(page: Page) {
  await expect(nameField(page)).toHaveCount(0);
  await expect(zoneButton(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Store details" }).getByText(ROLE_STORE)).toBeVisible();
  await expect(cantChange(page)).toHaveCount(1);
}

/** The addresses and the waiting invitation come only to a role with people.manage. */
async function expectAddresses(page: Page, shown: boolean) {
  const text = await mainText(page);
  for (const email of everyEmail()) shown ? expect(text).toContain(email) : expect(text).not.toContain(email);
  if (!shown) expect(text).not.toContain("@");
  await expect(invitationRow(page)).toHaveCount(shown ? 1 : 0);
}

test.describe("Store Manager", () => {
  test.use({ asRole: "store_manager" });

  test("edits the details, sees the Roles link, Invite, every address and the invitation", async ({ page }) => {
    await expectCommon(page);
    await expect(nameField(page)).toHaveValue(ROLE_STORE);
    await expect(zoneButton(page)).toBeVisible();
    await expect(cantChange(page)).toHaveCount(0);
    await expect(keyCard(page)).toBeVisible();
    await expect(rolesLink(page)).toHaveAttribute("href", "/store/roles");
    await expect(inviteButton(page)).toBeVisible();
    await expectAddresses(page, true);
  });
});

test.describe("Assistant Manager", () => {
  test.use({ asRole: "assistant_manager" });

  test("reads the details, and has the Roles link, Invite and every address", async ({ page }) => {
    await expectCommon(page);
    await expectReadOnlyDetails(page);
    await expect(rolesLink(page)).toBeVisible();
    await expect(inviteButton(page)).toBeVisible();
    await expectAddresses(page, true);
  });
});

test.describe("Visual Merchandising Manager", () => {
  test.use({ asRole: "vm_manager" });

  test("reads the details and has Invite and the addresses, but no Roles link", async ({ page }) => {
    await expectCommon(page);
    await expectReadOnlyDetails(page);
    await expect(keyCard(page)).toHaveCount(0);
    await expect(rolesLink(page)).toHaveCount(0);
    await expect(inviteButton(page)).toBeVisible();
    await expectAddresses(page, true);
  });
});

for (const role of ["vm_worker", "sales_associate"] as const) {
  test.describe(role === "vm_worker" ? "Visual Merchandising Worker" : "Sales Associate", () => {
    test.use({ asRole: role });

    test("reads the details and the names, with no Roles link, no Invite and no address", async ({ page }) => {
      await expectCommon(page);
      await expectReadOnlyDetails(page);
      await expect(rolesLink(page)).toHaveCount(0);
      await expect(inviteButton(page)).toHaveCount(0);
      await expectAddresses(page, false);
    });
  });
}

test.describe("old addresses", () => {
  test.describe("with roles.manage", () => {
    test.use({ asRole: "store_manager" });

    test("/people lands on /store and keeps its query", async ({ page }) => {
      await page.goto("/people");
      await expect(page).toHaveURL(/\/store$/);
      await page.goto("/people?x=1");
      await expect(page).toHaveURL(/\/store\?x=1$/);
    });

    test("/roles lands on /store/roles, which keeps the Store tab current and goes Back to Store", async ({ page }) => {
      await page.goto("/roles");
      await expect(page).toHaveURL(/\/store\/roles$/);
      await hydrated(page);
      await expect(page.getByRole("heading", { level: 1, name: "Roles and permissions" })).toBeVisible();
      await expect(storeTab(page)).toHaveAttribute("aria-current", "page");
      await page.locator("[data-page-header]").getByRole("link", { name: /^(Back to Store|← Store)$/ }).click();
      await expect(page).toHaveURL(/\/store$/);
    });
  });

  test.describe("without roles.manage", () => {
    test.use({ asRole: "vm_manager" });

    test("/roles ends on /no-access, and /people still lands on /store", async ({ page }) => {
      await expectRefused(page, "/roles");
      await page.goto("/people");
      await expect(page).toHaveURL(/\/store$/);
    });
  });
});

// Rotating the store's key changes the store it is done in, so it runs on a disposable account and store (account-store.ts).
test.describe("Encryption key", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test.setTimeout(90_000);
  // Leave the page before the account goes: its live store room reconnects, and a refused token (403) would reach the console-errors check.
  test.afterEach(async ({ page }) => {
    await page.goto("about:blank");
  });
  test.afterEach(clearAccounts);

  test("a Store Manager rotates the key: the card follows the store details and the version goes 1 to 2", async ({ page }) => {
    await signUpWithStore(page, newEmail(), "Rotate Me");
    await page.goto("/store");
    await hydrated(page);
    const card = keyCard(page);
    await expect(card).toContainText("Key version 1 · made when the store was created");
    const headings = await page.locator("main h2").allTextContents();
    expect(headings.indexOf("Encryption key")).toBe(headings.indexOf("Store details") + 1);

    await card.getByRole("button", { name: "Rotate key" }).click();
    const dialog = page.getByRole("dialog", { name: "Rotate the store's key?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Rotate key" }).click();
    await expect(card).toContainText(/Key version 2 · made /);
    await expect(card).not.toContainText("Key version 1");
  });

  test("a store with no key says so and has no button", async ({ page }) => {
    const email = newEmail();
    await signUpWithStore(page, email, "No Key Store");
    const db = sql();
    await db`delete from store_keys where store_id in (select m.organization_id from member m join "user" u on u.id = m.user_id where u.email = ${email})`;
    await page.goto("/store");
    await hydrated(page);
    await expect(keyCard(page)).toContainText("This store has no encryption key to rotate.");
    await expect(keyCard(page).getByRole("button")).toHaveCount(0);
  });
});
