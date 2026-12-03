// What each built-in role sees of Tasks (0.8.1 spec §8), in the shared role store, which keeps no tasks (the Hub specs
// count cards there): everyone with view opens /tasks and Yours is the default; New task is for the store, assistant
// and VM managers only, on the page, in the palette and at /tasks/new; the Team tasks card follows the same switch.
// The flows that need tasks, including a worker completing their own, are in tasks.spec.ts.

import type { Page } from "@playwright/test";

import { expect, hydrated, test } from "./fixtures";
import { ROLE_KEYS } from "./test-account";
import type { BuiltinRoleKey } from "../lib/access/roles";

const MANAGERS: BuiltinRoleKey[] = ["store_manager", "assistant_manager", "vm_manager"];

async function openTasks(page: Page) {
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
  await hydrated(page);
}

for (const key of ROLE_KEYS) {
  test.describe(key, () => {
    test.use({ asRole: key });
    const manages = MANAGERS.includes(key);

    test("sees Yours first, with Everyone beside it", async ({ page }) => {
      await openTasks(page);
      await expect(page.getByRole("button", { name: "Yours", pressed: true })).toBeVisible();
      await expect(page.getByText("Nothing assigned to you.")).toBeVisible();
      await page.getByRole("button", { name: "Everyone" }).click();
      await expect(page).toHaveURL(/view=everyone/);
      await expect(page.getByRole("group", { name: "Show" })).toBeVisible();
    });

    test(manages ? "has New task on the page and at /tasks/new" : "has no New task, and /tasks/new sends the role away", async ({ page }) => {
      await openTasks(page);
      const newTask = page.getByRole("link", { name: "New task" });
      if (manages) {
        await expect(newTask.first()).toBeVisible();
        await page.goto("/tasks/new");
        await expect(page.getByRole("heading", { level: 1, name: "New task" })).toBeVisible();
      } else {
        await expect(newTask).toHaveCount(0);
        await page.goto("/tasks/new");
        await expect(page).not.toHaveURL(/\/tasks\/new/);
      }
    });

    test(manages ? "finds New task in the palette" : "finds Tasks and Overdue tasks in the palette, and no New task", async ({ page }) => {
      await openTasks(page);
      await page.keyboard.press("ControlOrMeta+k");
      const palette = page.getByRole("dialog");
      await palette.getByRole("combobox").fill("task");
      await expect(palette.getByRole("option", { name: /^Tasks/ })).toBeVisible();
      await expect(palette.getByRole("option", { name: /^Overdue tasks/ })).toBeVisible();
      if (manages) await expect(palette.getByRole("option", { name: /^New task/ })).toBeVisible();
      else await expect(palette.getByRole("option", { name: /^New task/ })).toHaveCount(0);
    });
  });
}
