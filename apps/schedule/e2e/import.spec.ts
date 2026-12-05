// Importing Electron schedule files (0.8.4d, spec §7.4): two synthetic files into a new schedule, one day edited in the
// preview, then the same file again is skipped. One disposable account; the files hold invented names only.

import { expect, test, type Page } from "@playwright/test";

import { e2eFiles } from "../lib/import/fixtures";
import { clearAccounts, clearMail, fillSignUp, hydrated, LIMINAL_BLOOM, newEmail, newPerson, SCHEDULE_APP } from "./accounts";

test.describe.configure({ mode: "serial", timeout: 90_000 });

const worker = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const email = newEmail();
let page: Page;
let closePerson: () => Promise<void> = async () => {};
const files = () => e2eFiles().map((f) => ({ name: f.name, mimeType: "application/json", buffer: Buffer.from(f.body) }));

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

test("two files become two days of a new schedule, and a day can be changed in the preview", async () => {
  await page.goto("/import");
  await page.waitForURL(`${LIMINAL_BLOOM}/sign-in?**`);
  await page.getByRole("link", { name: "Need an account? Create one" }).click();
  await page.waitForURL(`${LIMINAL_BLOOM}/sign-up?**`);
  await fillSignUp(page, email, "Import Tester");
  await page.waitForURL(`${SCHEDULE_APP}/import`);
  await hydrated(page);

  await page.getByLabel("Name").fill("Imported spring");
  await page.getByLabel("Schedule files (.json)").setInputFiles(files());
  await expect(page.getByRole("list", { name: "Files" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText("3 times · 4 people · 4 blocks").first()).toBeVisible();
  await page.getByRole("list", { name: "Files" }).locator("input[type=date]").nth(1).fill("2031-03-05");
  await page.getByRole("button", { name: "Import" }).click();
  const result = page.getByRole("status").filter({ hasText: "Imported:" });
  await expect(result).toContainText("Imported: day-a.json");
  await expect(result).toContainText("Imported: day-b.json");

  await page.getByRole("link", { name: "Open the schedule" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Imported spring" })).toBeVisible();
  const path = new URL(page.url()).pathname;
  await page.goto(`${path}?view=day&day=2031-03-05`);
  await hydrated(page);
  await expect(page.getByRole("button", { name: /^Refold wall, / }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Huddle, / })).toBeVisible();
  await page.goto(`${path}?view=day&day=2031-03-03`);
  await hydrated(page);
  await expect(page.getByRole("button", { name: /^Huddle, / })).toBeVisible();
  await page.goto(`${path}?view=day&day=2031-03-04`);
  await hydrated(page);
  await expect(page.getByRole("button", { name: /^Huddle, / })).toHaveCount(0);
});

test("importing a file for a day that already has a schedule skips it", async () => {
  await page.goto("/import");
  await hydrated(page);
  await page.getByLabel("Import into").selectOption({ label: "Imported spring" });
  await page.getByLabel("Schedule files (.json)").setInputFiles(files().slice(0, 1));
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Skipped:" })).toContainText("already has a schedule");
});
