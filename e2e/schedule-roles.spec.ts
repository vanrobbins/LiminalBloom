// What each built-in role sees of the VM schedule (0.8.2 spec §9): everyone with view opens /schedule and reads a day;
// only the store, assistant and VM managers (schedule.edit) get the editing controls, the Colours menu and the Hub's VM
// time card. The role store keeps its day on a far-off date (schedule-store.ts), so the Hub specs' counts don't move.
// The editing flows are in schedule.spec.ts; a save refused for a role without the switch is in the package's DB test.

import type { Page } from "@playwright/test";

import { expect, hydrated, test } from "./fixtures";
import { roleStoreId } from "./role-store";
import { READABLE_DAY, seedReadableDay } from "./schedule-store";
import { ROLE_KEYS } from "./test-account";
import type { BuiltinRoleKey } from "../lib/access/roles";

const EDITORS: BuiltinRoleKey[] = ["store_manager", "assistant_manager", "vm_manager"];

test.beforeAll(async () => {
  await seedReadableDay((await roleStoreId())!);
});

async function openDay(page: Page) {
  await page.goto(`/schedule?view=day&week=${READABLE_DAY}&day=${READABLE_DAY}`);
  await expect(page.getByRole("heading", { level: 1, name: "Schedule" })).toBeVisible();
  await hydrated(page);
  await expect(page.getByRole("button", { name: /^E2E Connect, 7:00/ })).toBeVisible();
}

for (const key of ROLE_KEYS) {
  test.describe(key, () => {
    test.use({ asRole: key });
    const edits = EDITORS.includes(key);

    test(edits ? "reads the day and has the editing controls" : "reads the day with no editing controls", async ({ page }) => {
      await openDay(page);
      await expect(page.getByText("E2E Reader Person", { exact: true })).toBeVisible();
      for (const name of ["Add time", "Undo", "More for the schedule"]) await expect(page.getByRole("button", { name })).toHaveCount(edits ? 1 : 0);
      await expect(page.getByRole("button", { name: "Add person" })).toHaveCount(edits ? 1 : 0);
      await expect(page.getByRole("button", { name: /^Add block for / })).toHaveCount(0); // the one time is covered by the whole-team block
      await expect(page.getByRole("textbox", { name: "Priorities" })).toHaveCount(edits ? 1 : 0);
    });

    test("opens a block read only, or with its fields for an editor", async ({ page }) => {
      await openDay(page);
      await page.getByRole("button", { name: /^E2E Connect, 7:00/ }).click();
      const sheet = page.getByRole("dialog", { name: "E2E Connect" });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByText("Whole team")).toBeVisible();
      await expect(sheet.getByLabel("Label")).toHaveCount(edits ? 1 : 0);
      await expect(sheet.locator("button", { hasText: edits ? "Done" : "Close" })).toBeVisible(); // the sheet's own X is a Close too
    });

    test(edits ? "has the VM time card on the Hub and Schedule in the palette" : "has no VM time card on the Hub", async ({ page }) => {
      await page.goto("/home");
      await expect(page.getByRole("heading", { level: 1, name: "Hub" })).toBeVisible();
      await hydrated(page);
      await expect(page.getByRole("region", { name: "VM time" })).toHaveCount(edits ? 1 : 0);
      if (!edits) return;
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("dialog").getByRole("combobox").fill("schedule");
      await expect(page.getByRole("dialog").getByRole("option", { name: /Schedule/ }).first()).toBeVisible();
    });
  });
}
