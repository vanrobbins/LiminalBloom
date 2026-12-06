import { expect, test } from "./fixtures";
import { TEST_ACCOUNT } from "./test-account";

test.use({
  storageState: { cookies: [], origins: [] },
  // The browser logs the 401 from a rejected sign-in; that is the point here.
  allowedConsoleError: /401|Failed to load resource/,
});

test("a wrong password shows the error next to the form", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Work email").fill(TEST_ACCOUNT.email);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page.getByText("That email and password do not match.")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("signing in lands on Home, with no \"Opened <store>\" toast", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Work email").fill(TEST_ACCOUNT.email);
  await page.getByLabel("Password", { exact: true }).fill(TEST_ACCOUNT.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByText(/^Opened /)).toHaveCount(0);
});

test("the sign-in page links to the legal pages", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("link", { name: "Privacy", exact: true })).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("link", { name: "Terms", exact: true })).toHaveAttribute("href", "/terms");
});
