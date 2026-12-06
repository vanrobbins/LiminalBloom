// Helpers for the schedule app's e2e (0.8.4b). Sign-in, sign-up and confirmation live on Liminal Bloom (:3000), so
// accounts are made there, through its screens, and the outbox (e2e/mail-outbox.ts) stands in for the inbox.
// Addresses are disposable (e2e/account-store.ts); clearAccounts removes them with their schedules (cascade).

import type { Browser, BrowserContext, Page } from "@playwright/test";

import { newEmail, PASSWORD } from "../../../e2e/account-store";
import { hydrated } from "../../../e2e/fixtures";
import { confirmByMail } from "../../../e2e/mail-outbox";
import { freshAddress } from "../../../e2e/two-factor-screens";

export { clearAccounts, newEmail, PASSWORD } from "../../../e2e/account-store";
export { clearMail } from "../../../e2e/mail-outbox";
export { hydrated } from "../../../e2e/fixtures";

export const LIMINAL_BLOOM = "http://localhost:3000";
export const SCHEDULE_APP = "http://localhost:3001";

/** A browser context with nobody signed in, at the size of the project. */
export async function newPerson(browser: Browser, viewport: { width: number; height: number }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport, storageState: { cookies: [], origins: [] }, baseURL: SCHEDULE_APP });
  return { context, page: await context.newPage() };
}

/** Fills Liminal Bloom's sign-up screen (reached from wherever the page is now, or by address) and submits it. */
export async function fillSignUp(page: Page, email: string, name: string) {
  await hydrated(page);
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("checkbox", { name: /16 or older/ }).check();
  await page.getByRole("button", { name: "Create account" }).click();
}

/** Signs up on Liminal Bloom (the outbox signs the new account in) and follows the confirmation mail's link. */
export async function signUpConfirmed(page: Page, email: string, name: string) {
  await freshAddress(page.context());
  await page.goto(`${LIMINAL_BLOOM}/sign-up`);
  await fillSignUp(page, email, name);
  await page.waitForURL(/localhost:3000\/(home|welcome)/);
  await confirmByMail(page, email);
}

/** Signs in on Liminal Bloom's screen, then lands on the schedule app's list. */
export async function signInThenSchedules(page: Page, email: string) {
  await freshAddress(page.context());
  await page.goto(`${LIMINAL_BLOOM}/sign-in?next=${encodeURIComponent(`${SCHEDULE_APP}/`)}`);
  await hydrated(page);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(`${SCHEDULE_APP}/`);
  await hydrated(page);
}
