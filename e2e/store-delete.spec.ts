// Deleting a store through the screens (0.8.10 spec §8): a Store Manager deletes a standalone store with its name and password and the next store
// opens; a VM Worker is not offered it; a company owner deletes a company store from /company; a Liminal Bloom admin deletes any store with a
// reason. Every delete leaves one record. Disposable accounts and stores; the shared role store is only looked at.

import type { Page } from "@playwright/test";

import { adminContext } from "./admin-account";
import { clearActionData, REASON, storeOf } from "./admin-actions-store";
import { clearAccounts, PASSWORD, signUpWithStore } from "./account-store";
import { clearCompanies, newEmail, signUpOwnerWithStore } from "./company-store";
import { expect, hydrated, test } from "./fixtures";
import { relaxTwoFactor } from "./relax-two-factor";
import { clearLifecycle, deletionOf, lifeName, storeIdByName } from "./lifecycle-store";

test.setTimeout(120_000);

test.afterEach(async () => {
  await clearLifecycle();
  await clearCompanies();
  await clearAccounts();
  await clearActionData();
});

/** Opens the delete dialog's fields: the name in any case, and either a password or a reason. */
async function fill(page: Page, name: string, secret: { password: string } | { reason: string }) {
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Delete store" })).toBeDisabled();
  await dialog.getByLabel("Type the store's name to confirm").fill(name.toLowerCase());
  if ("password" in secret) await dialog.getByLabel("Your password", { exact: true }).fill(secret.password);
  else await dialog.getByLabel("Reason").fill(secret.reason);
  return dialog;
}

test.describe("a Store Manager's own store", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("is deleted with its name and password, and the next store opens", async ({ page }) => {
    const email = newEmail();
    const first = lifeName("keep");
    const second = lifeName("go");
    await signUpWithStore(page, email, first);
    await page.goto("/create-store");
    await page.getByLabel("Store name").fill(second);
    await page.getByRole("button", { name: "Create store" }).click();
    await page.waitForURL(/\/(setup|account)$/);
    // A new Store Manager role asks for two-step sign-in; these specs are not about that (relax-two-factor.ts).
    await relaxTwoFactor([email]);

    await page.goto("/store");
    await hydrated(page);
    await page.getByRole("region", { name: "Delete store" }).getByRole("button", { name: "Delete store" }).click();
    // A wrong password says so and deletes nothing.
    let dialog = await fill(page, second, { password: "wrong-password-1" });
    await dialog.getByRole("button", { name: "Delete store" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("That password isn't right.");
    expect(await storeIdByName(second)).not.toBeNull();
    // The right one deletes it: a toast, and the person's other store opens.
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Your password", { exact: true }).fill(PASSWORD);
    await dialog.getByRole("button", { name: "Delete store" }).click();
    await expect(page.getByText(`${second} was deleted.`).first()).toBeVisible();
    await page.waitForURL("**/home");
    expect(await storeIdByName(second)).toBeNull();
    expect(await storeIdByName(first)).not.toBeNull();
    expect(await deletionOf(second)).toMatchObject({ via: "store", reason: null, company_id: null, deleted_by_name: "Acct Tester" });
  });

  test("with no other store, deleting the only one leaves the person with no store", async ({ page }) => {
    const name = lifeName("only");
    await signUpWithStore(page, newEmail(), name);
    await page.goto("/store");
    await hydrated(page);
    await page.getByRole("region", { name: "Delete store" }).getByRole("button", { name: "Delete store" }).click();
    const dialog = await fill(page, name, { password: PASSWORD });
    await dialog.getByRole("button", { name: "Delete store" }).click();
    await page.waitForURL("**/welcome");
    expect(await deletionOf(name)).toMatchObject({ via: "store" });
  });
});

test.describe("a VM Worker", () => {
  test.use({ asRole: "vm_worker" });

  test("is not offered Delete store", async ({ page }) => {
    await page.goto("/store");
    await expect(page.getByRole("heading", { level: 1, name: "Store" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Delete store" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete store" })).toHaveCount(0);
  });
});

test.describe("a company store", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("is deleted by the company owner from /company, and the company stays", async ({ page }) => {
    const name = lifeName("co");
    await signUpOwnerWithStore(page, newEmail(), name, `E2E Life Co ${name.slice(-6)}`);
    await page.goto("/company");
    await hydrated(page);
    await page.getByRole("button", { name: `More for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const dialog = await fill(page, name, { password: PASSWORD });
    await expect(dialog).toContainText("the company catalog stays");
    await dialog.getByRole("button", { name: "Delete store" }).click();
    await expect(page.getByText(`${name} was deleted.`).first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Stores" }).getByText(name)).toHaveCount(0);
    expect(await storeIdByName(name)).toBeNull();
    // The record is the company's; its catalog was never the store's to delete (the setup helper leaves the store a catalog row of its own, so catalog_id is not asserted).
    expect(await deletionOf(name)).toMatchObject({ via: "company", company_id: expect.any(String) });
  });
});

test.describe("an admin", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("deletes any store with a reason, and the record says so", async ({ page, browser }, testInfo) => {
    const name = lifeName("admin");
    const email = newEmail();
    await signUpWithStore(page, email, name);
    const store = await storeOf(email);
    const { page: admin } = await adminContext(browser, testInfo);
    try {
      await admin.goto(`/admin/stores/${store}`);
      await hydrated(admin);
      await admin.getByRole("button", { name: "Delete store" }).click();
      const dialog = await fill(admin, name, { reason: `${REASON} delete ${name}` });
      await expect(dialog.getByLabel("Your password", { exact: true })).toHaveCount(0);
      await dialog.getByRole("button", { name: "Delete store" }).click();
      await admin.waitForURL("**/admin/stores");
      expect(await storeIdByName(name)).toBeNull();
      expect(await deletionOf(name)).toMatchObject({ via: "admin", reason: `${REASON} delete ${name}` });
    } finally {
      await admin.context().close();
    }
  });
});
