// The personal-schedule flow (0.8.4 spec 10): a signed-out visit goes to Liminal Bloom's sign-in and comes back, a new
// schedule gets a day and a block that survive a reload, it is renamed and deleted, and signing out of this app signs
// out of Liminal Bloom too (the cookie is shared on localhost). One disposable account; saves land ~600 ms after an edit.

import { expect, test, type Page } from "@playwright/test";

import { setTermsVersion } from "../../../e2e/account-data-store";
import { clearAccounts, clearMail, fillSignUp, hydrated, LIMINAL_BLOOM, newEmail, newPerson, SCHEDULE_APP } from "./accounts";

test.describe.configure({ mode: "serial", timeout: 90_000 });

const worker = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const email = newEmail();
const NAME = "Plans Tester";
const dialog = (page: Page) => page.getByRole("dialog");

// One browser context for the whole file: the account made in the first test stays signed in for the rest.
let page: Page;
let closePerson: () => Promise<void> = async () => {};

test.beforeAll(async ({ browser }, testInfo) => {
  const person = await newPerson(browser, testInfo.project.use.viewport!);
  page = person.page;
  closePerson = () => person.context.close();
});

test.afterAll(async () => {
  await closePerson().catch(() => {});
  await clearAccounts();
  await clearMail(`e2e_acct_${worker}_%`);
});

test("signed out, the schedule app sends you to Liminal Bloom and back after sign-up", async () => {
  await page.goto("/");
  await page.waitForURL(`${LIMINAL_BLOOM}/sign-in?**`);
  expect(new URL(page.url()).searchParams.get("next")).toBe(`${SCHEDULE_APP}/`);
  await page.getByRole("link", { name: "Need an account? Create one" }).click();
  await page.waitForURL(`${LIMINAL_BLOOM}/sign-up?**`);
  await fillSignUp(page, email, NAME);
  await page.waitForURL(`${SCHEDULE_APP}/`);
  await expect(page.getByRole("heading", { level: 1, name: "Schedules" })).toBeVisible();
  await expect(page.getByText("You have no schedules yet.")).toBeVisible();
  // The footer points at Liminal Bloom's own pages (this app has none).
  await expect(page.getByRole("link", { name: "Privacy", exact: true })).toHaveAttribute("href", `${LIMINAL_BLOOM}/privacy`);
});

test("an account whose terms are out of date is sent to Liminal Bloom's /agree and back to the same page after agreeing", async () => {
  await setTermsVersion(email, "2020-01-01");
  await page.goto("/");
  await page.waitForURL(`${LIMINAL_BLOOM}/agree?**`);
  expect(new URL(page.url()).searchParams.get("next")).toBe(`${SCHEDULE_APP}/`);
  // The server-action form's hidden field never hydrates: wait on the client cards below it.
  await hydrated(page, "section[aria-labelledby=dont-agree]");
  await page.getByRole("button", { name: "Agree and continue" }).click();
  await page.waitForURL(`${SCHEDULE_APP}/`);
  await expect(page.getByRole("heading", { level: 1, name: "Schedules" })).toBeVisible();
});

test("a new schedule is renamed, gets a day and a block, and a reload keeps them", async () => {
  await page.goto("/");
  await hydrated(page);
  await page.getByRole("button", { name: "New schedule" }).click();
  await dialog(page).getByLabel("Name").fill("Spring plan");
  await dialog(page).getByRole("button", { name: "Create" }).click();
  await page.waitForURL(/\/s\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { level: 1, name: "Spring plan" })).toBeVisible();
  const id = /\/s\/([0-9a-f-]{36})/.exec(page.url())![1];

  await page.getByRole("link", { name: "All schedules" }).click();
  await hydrated(page);
  await page.getByRole("button", { name: "Rename Spring plan" }).click();
  await dialog(page).getByLabel("Name").fill("Autumn plan");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("link", { name: /Autumn plan/ })).toBeVisible();

  await page.goto(`/s/${id}?view=day`);
  await hydrated(page);
  await page.getByRole("button", { name: "Start blank" }).click();
  await page.getByRole("button", { name: "Add time" }).click();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(dialog(page)).toBeHidden();
  await page.getByRole("button", { name: "Add person" }).click();
  await dialog(page).getByLabel("Name", { exact: true }).fill("Guest Helper");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(dialog(page)).toBeHidden();
  await page.getByRole("button", { name: /^Add block for Guest Helper at / }).click();
  await dialog(page).getByLabel("Label").fill("Refold");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: /^Refold, / })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();

  await page.reload();
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: "Autumn plan" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Refold, / })).toBeVisible();
});

test("an owner deletes a schedule after a confirmation", async () => {
  await page.goto("/");
  await hydrated(page);
  await page.getByRole("button", { name: "Delete Autumn plan" }).click();
  await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog(page).getByRole("button", { name: "Delete schedule" }).click();
  await expect(page.getByText("You have no schedules yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Autumn plan/ })).toHaveCount(0);
});

test("signing out of the schedule app signs out of Liminal Bloom too", async () => {
  await page.goto("/");
  await hydrated(page);
  await page.getByLabel("Account menu").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(`${LIMINAL_BLOOM}/sign-in**`);
  await page.goto(`${LIMINAL_BLOOM}/home`);
  await expect(page).toHaveURL(/\/sign-in/);
  await page.goto("/");
  await page.waitForURL(`${LIMINAL_BLOOM}/sign-in?**`);
});
