// Delete account through the screens (0.8.10.5): a sole member is refused with their store named; once the store is deleted the account goes,
// with a toast on the landing page, the old password no longer signing in, an "account deleted" mail and one audit row with no name. An
// invited Associate deletes theirs and the store still shows their name on the task they had.

import { accountDeletedRows, addTaskFor, clearAccountDeleted, joinStore, signUpOnly, userExists } from "./account-data-store";
import { clearAccounts, newEmail, otherDevice, PASSWORD, signUpWithStore } from "./account-store";
import { expect, hydrated, test } from "./fixtures";
import { clearLifecycle } from "./lifecycle-store";
import { mailCount, waitForMail } from "./mail-outbox";
import { freshAddress } from "./two-factor-screens";

test.use({ storageState: { cookies: [], origins: [] }, allowedConsoleError: /401|Failed to load resource/ });
test.setTimeout(150_000);

const deleted: string[] = [];
test.afterEach(async () => {
  await clearAccountDeleted(deleted.splice(0));
  await clearLifecycle();
  await clearAccounts();
});

/** The dialog open on Account (or /welcome), the email typed in any case, and the password. */
async function fillDelete(page: import("@playwright/test").Page, email: string, password: string) {
  await page.getByRole("region", { name: "Delete account" }).getByRole("button", { name: "Delete account" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Delete account" })).toBeDisabled();
  await dialog.getByLabel("Type your email to confirm").fill(email.toUpperCase());
  await dialog.getByLabel("Your password", { exact: true }).fill(password);
  return dialog;
}

test("a sole member is refused with the store named; after the store is deleted the account goes", async ({ page }) => {
  const email = newEmail();
  const store = `E2E Life only ${Date.now().toString(36)}`;
  await signUpWithStore(page, email, store);
  await page.goto("/account");
  await hydrated(page);

  let dialog = await fillDelete(page, email, PASSWORD);
  await dialog.getByRole("button", { name: "Delete account" }).click();
  await expect(dialog.getByText(`You are the only person in ${store}`)).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Open Store" })).toBeVisible();
  expect(await userExists(email)).toBe(true);
  await page.keyboard.press("Escape");

  // Delete the store (0.8.10), which leaves the person with no store: their account is on /welcome.
  await page.goto("/store");
  await hydrated(page);
  await page.getByRole("region", { name: "Delete store" }).getByRole("button", { name: "Delete store" }).click();
  const storeDialog = page.getByRole("dialog");
  await storeDialog.getByLabel("Type the store's name to confirm").fill(store);
  await storeDialog.getByLabel("Your password", { exact: true }).fill(PASSWORD);
  await storeDialog.getByRole("button", { name: "Delete store" }).click();
  await page.waitForURL("**/welcome");
  await hydrated(page);

  // A wrong password first: nothing happens.
  dialog = await fillDelete(page, email, "wrong-password-1");
  await dialog.getByRole("button", { name: "Delete account" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("That password isn't right.");
  expect(await userExists(email)).toBe(true);

  const before = await mailCount(email);
  await dialog.getByLabel("Your password", { exact: true }).fill(PASSWORD);
  await dialog.getByRole("button", { name: "Delete account" }).click();
  deleted.push(email);
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByText("Your account was deleted.").first()).toBeVisible();
  expect(await userExists(email)).toBe(false);
  const mail = await waitForMail(email, { after: before, kind: "account-deleted" });
  expect(mail.subject).toBe("Your Liminal Bloom account was deleted");
  const audit = await accountDeletedRows(email);
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ actor_id: null, actor_name: "Account holder", target_kind: "user" });
  expect(JSON.stringify(audit[0]).toLowerCase()).not.toContain("acct tester");

  // The old session is gone, and the old password no longer signs in.
  await page.goto("/home");
  await page.waitForURL("**/sign-in");
  const other = await otherDevice(page.context().browser()!, page);
  try {
    await freshAddress(other.context);
    await other.page.goto("/sign-in");
    await hydrated(other.page);
    await other.page.getByLabel("Work email").fill(email);
    await other.page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await other.page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(other.page.getByText("That email and password do not match.")).toBeVisible();
  } finally {
    await other.context.close();
  }
});

test("an invited Associate deletes their account and the store still shows their name on their task", async ({ page, browser }) => {
  const boss = newEmail();
  const store = `E2E Life team ${Date.now().toString(36)}`;
  await signUpWithStore(page, boss, store);
  const crew = await otherDevice(browser, page);
  try {
    const email = newEmail();
    await signUpOnly(crew.page, email, "Ada Associate");
    await joinStore(email, store, "Sales Associate");
    const title = await addTaskFor(email, store, "Ada Associate");

    await crew.page.goto("/account");
    await hydrated(crew.page);
    const dialog = await fillDelete(crew.page, email, PASSWORD);
    await dialog.getByRole("button", { name: "Delete account" }).click();
    deleted.push(email);
    await crew.page.waitForURL((url) => url.pathname === "/");
    expect(await userExists(email)).toBe(false);

    // The Store Manager still sees the task with the name it was given, now with nobody to hold it.
    await page.goto("/tasks");
    await hydrated(page);
    await page.getByRole("button", { name: "Everyone" }).click();
    await page.getByText(title).first().click();
    await expect(page.getByText(/Left the store: Ada Associate/)).toBeVisible();
  } finally {
    await crew.context.close();
  }
});
