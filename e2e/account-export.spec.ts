// Download my data (0.8.10.5) through the screens: a wrong password gives nothing, the right one saves a dated JSON file with the
// documented sections, and the text holds no secret word.

import { clearAccounts, newEmail, PASSWORD, signUpWithStore } from "./account-store";
import { expect, hydrated, test } from "./fixtures";

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(120_000);

test.afterEach(clearAccounts);

test("a wrong password saves nothing; the right one saves the person's own data with no secret in it", async ({ page }) => {
  const email = newEmail();
  await signUpWithStore(page, email, `E2E Export ${Date.now().toString(36)}`);
  await page.goto("/account");
  await hydrated(page);
  const card = page.getByRole("region", { name: "Download my data" });
  await expect(card.getByRole("button", { name: "Download my data" })).toBeDisabled();

  await card.getByLabel("Your password", { exact: true }).fill("not-the-password");
  await card.getByRole("button", { name: "Download my data" }).click();
  await expect(card.getByRole("alert")).toHaveText("That password isn't right.");

  await card.getByLabel("Your password", { exact: true }).fill(PASSWORD);
  const [download] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "Download my data" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^liminal-bloom-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await download.path();
  const text = await (await import("node:fs/promises")).readFile(path, "utf8");
  const data = JSON.parse(text);
  expect(Object.keys(data)).toEqual(expect.arrayContaining(["exportedAt", "termsVersion", "profile", "signInMethods", "sessions", "memberships", "personalSchedules", "helpThreads", "tasks", "invitations"]));
  expect(data.profile.email).toBe(email);
  expect(data.memberships).toHaveLength(1);
  expect(data.signInMethods.emailSignIn).toBe(true);
  for (const word of ["token", "secret", "sealed", "password", "backup", "publicKey", "counter"]) expect(text.toLowerCase(), word).not.toContain(word.toLowerCase());
  await expect(card.getByRole("status")).toContainText("Saved as liminal-bloom-");
});
