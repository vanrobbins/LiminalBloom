// The terms at sign-up and again at /agree (0.8.10.5): the sign-up needs the box, a ticked one lands in the app with the version and time
// stored, and a person whose stored version is old is sent to /agree from any page and returns to it after agreeing.

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";

import { clearAccounts, newEmail, PASSWORD, signInOnScreen, signUpWithStore } from "./account-store";
import { setTermsVersion, signUpOnly, termsOf } from "./account-data-store";
import { expect, hydrated, test } from "./fixtures";
import { freshAddress } from "./two-factor-screens";

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(120_000);

test.afterEach(clearAccounts);

test("sign-up with the box unticked is refused in place; ticked it lands in the app with the version and time stored", async ({ page }) => {
  const email = newEmail();
  await freshAddress(page.context());
  await page.goto("/sign-up");
  await hydrated(page);
  await page.getByLabel("Name").fill("Terms Tester");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  const box = page.getByRole("checkbox", { name: /16 or older/ });
  await expect(box).not.toBeChecked();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Tick the box to create an account.")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-up$/);
  expect((await termsOf(email)).version).toBeNull();

  await box.check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/(home|welcome)/);
  const stored = await termsOf(email);
  expect(stored.version).toBe(TERMS_VERSION);
  expect(stored.at).not.toBeNull();
});

test("an old stored version sends the person to /agree from a page, and Agree returns them to it", async ({ page }) => {
  const email = newEmail();
  await signUpWithStore(page, email, `E2E Terms ${Date.now().toString(36)}`);
  await setTermsVersion(email, "2020-01-01");

  await page.goto("/products");
  await page.waitForURL(/\/agree\?next=%2Fproducts$/);
  await expect(page.getByRole("heading", { level: 1, name: "Agree to continue" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Don't agree?" })).toBeVisible();
  // The form's own hidden action field is never hydrated (a server-action form), so wait on the client cards below it.
  await hydrated(page, "section[aria-labelledby=dont-agree]");
  await page.getByRole("button", { name: "Agree and continue" }).click();
  await page.waitForURL("**/products");
  expect((await termsOf(email)).version).toBe(TERMS_VERSION);
  // Agreed: /agree has nothing to show.
  await page.goto("/agree");
  await page.waitForURL("**/home");
});

test("a person who never agreed (no stored version) signs in to /agree, and Sign out leaves", async ({ page }) => {
  const email = newEmail();
  await signUpOnly(page, email);
  await setTermsVersion(email, null);
  await page.context().clearCookies();
  await freshAddress(page.context());
  await page.goto("/sign-in");
  await hydrated(page);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/agree/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/sign-in");
  // Signing in again is the same: no way into the app without agreeing.
  await signInOnScreen(page, email, PASSWORD).catch(() => undefined);
  await expect(page).toHaveURL(/\/agree/);
});
