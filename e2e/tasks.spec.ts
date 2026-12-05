// Tasks (0.8.1 spec §8): a VM Manager creates a linked task from Planogram Detail (prefill checked), assigns the worker with a
// due date in the past, the worker's Hub shows it Overdue, the worker starts and completes it (confirm), and Planogram Detail
// reads "Set on the floor"; a newer version makes the line go. Then a Quick Adjust task: refused while a draft, done once it
// is published. Then a plain task, found under Unassigned and deleted. One store of its own (tasks-store.ts), two people.

import type { Page } from "@playwright/test";

import { clearAccounts } from "./account-store";
import { expect, hydrated, test } from "./fixtures";
import { newPerson, type Person } from "./invite-in-app-page";
import { storeOf } from "./live-planogram-store";
import "./map-store"; // loads .env.local
import { becomeRole, joinAs } from "./review-store";
import { addDraftAdjustment, planogramVersion, publishAdjustment, publishNewVersion, seedTasksStore, taskStates, type TasksSeed } from "./tasks-store";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial", timeout: 90_000 });

const suffix = Math.random().toString(36).slice(2, 8);
const STORE = `Tasks Place ${suffix}`;
const WORKER = "Wren Worker";
let manager: Person; // the store's creator, moved to VM Manager
let worker: Person;
let seed: TasksSeed;

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  manager = await newPerson(browser, testInfo, "Acct Tester", STORE);
  worker = await newPerson(browser, testInfo, WORKER);
  const store = await storeOf(manager.email);
  seed = await seedTasksStore(store);
  await becomeRole(manager.email, store, "vm_manager");
  await joinAs(worker.email, STORE, "vm_worker");
});
test.afterAll(async () => {
  for (const p of [manager, worker]) await p?.context.close().catch(() => {});
  await clearAccounts();
});

const detail = () => `/planograms/${seed.fixtureId}`;

async function go(page: Page, url: string) {
  await page.goto(url);
  await hydrated(page);
}

/** Picks a person in the "Assigned to" list. */
async function assign(page: Page, name: string) {
  await page.getByRole("button", { name: /^Assigned to/ }).click();
  await page.getByRole("dialog", { name: "Assigned to" }).getByRole("button", { name, exact: true }).click();
}

const sheet = (page: Page, title: string) => page.getByRole("dialog", { name: title });

test("the manager adds a task from Planogram Detail: the form is prefilled, and saving opens the task", async () => {
  const page = manager.page;
  await go(page, detail());
  await page.getByRole("button", { name: "More actions" }).first().click();
  await page.getByRole("menuitem", { name: "Add task" }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/new\\?fixture=${seed.fixtureId}`));
  await expect(page.getByRole("heading", { level: 1, name: "New task" })).toBeVisible();
  await hydrated(page);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Set Table 1 to Version 1");
  await expect(page.getByRole("button", { name: "For Planogram: Table 1" })).toBeVisible();
  await assign(page, WORKER);
  await page.getByLabel("Due date").fill(daysAgo(2));
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/tasks\?open=/);
  await expect(sheet(page, "Set Table 1 to Version 1")).toBeVisible();
  await expect(sheet(page, "Set Table 1 to Version 1").getByText("Overdue").first()).toBeVisible();
  expect(await taskStates(seed.store)).toEqual(["Set Table 1 to Version 1:not_started"]);
});

test("the worker's Hub shows it Overdue; she starts it and marks it complete after the confirm", async () => {
  const page = worker.page;
  await go(page, "/home");
  const card = page.getByRole("region", { name: "Your tasks" });
  await expect(card.getByRole("link", { name: /Set Table 1 to Version 1/ })).toContainText("Overdue");
  await card.getByRole("link", { name: /Set Table 1 to Version 1/ }).click();
  await expect(page).toHaveURL(/\/tasks\?open=/);
  const task = sheet(page, "Set Table 1 to Version 1");
  await expect(task).toBeVisible();
  await expect(task.getByText("Version 1 isn't set on the floor yet")).toBeVisible();
  await task.getByRole("button", { name: "Start" }).click();
  await expect(task.getByRole("button", { name: "Start" })).toHaveCount(0);
  expect(await taskStates(seed.store)).toEqual(["Set Table 1 to Version 1:in_progress"]);
  const versionBefore = await planogramVersion(seed);
  await task.getByRole("button", { name: "Mark complete" }).click();
  const confirm = page.getByRole("dialog", { name: "Mark complete?", description: "Table 1 Version 1 will show as set on the floor." });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Mark complete" }).click();
  await expect(confirm).toBeHidden();
  await expect(task.getByText(/by Wren Worker/)).toBeVisible();
  expect(await taskStates(seed.store)).toEqual(["Set Table 1 to Version 1:complete"]);
  expect(await planogramVersion(seed), "completing does not bump the planogram").toBe(versionBefore);
});

test("Planogram Detail reads Set on the floor, and a newer version takes the line away", async () => {
  const page = worker.page;
  await go(page, detail());
  await expect(page.locator("[data-floor-set]")).toContainText("Set on the floor");
  await expect(page.locator("[data-floor-set]")).toContainText("Wren Worker");
  await publishNewVersion(seed);
  await page.reload();
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: "Table 1" })).toBeVisible();
  await expect(page.locator("[data-floor-set]")).toHaveCount(0);
});

test("a Quick Adjust task is refused while the Quick Adjust is a draft, and completes once it is published", async () => {
  const adjustment = await addDraftAdjustment(seed);
  const page = manager.page;
  await go(page, `/planograms/${seed.fixtureId}/adjust`);
  await page.getByRole("link", { name: "Add task" }).click();
  await expect(page).toHaveURL(new RegExp(`adjustment=${adjustment}`));
  await hydrated(page);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Set the Quick Adjust on Table 1");
  await expect(page.getByRole("button", { name: "For Quick Adjust: Table 1" })).toBeVisible();
  await assign(page, WORKER);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/tasks\?open=/);

  const w = worker.page;
  await go(w, "/tasks");
  await w.getByRole("button", { name: /Set the Quick Adjust on Table 1/ }).click();
  const task = sheet(w, "Set the Quick Adjust on Table 1");
  await task.getByRole("button", { name: "Mark complete" }).click();
  const confirm = w.getByRole("dialog", { name: /Mark complete\?/ });
  await confirm.getByRole("button", { name: "Mark complete" }).click();
  await expect(confirm.getByRole("alert")).toHaveText("This Quick Adjust isn't published yet.");
  await publishAdjustment(adjustment);
  await confirm.getByRole("button", { name: "Mark complete" }).click();
  await expect(confirm).toBeHidden();
  expect(await taskStates(seed.store)).toEqual(["Set Table 1 to Version 1:complete", "Set the Quick Adjust on Table 1:complete"]);
  await go(w, `/planograms/${seed.fixtureId}/adjust`);
  await expect(w.locator("[data-floor-set]")).toContainText("Set on the floor");
});

test("a plain task is found under Unassigned and deleted after the confirm", async () => {
  const page = manager.page;
  await go(page, "/tasks/new");
  await page.getByRole("textbox", { name: "Title" }).fill("Refold the denim wall");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/tasks\?open=/);
  await page.getByRole("dialog", { name: "Refold the denim wall" }).getByRole("button", { name: "Close" }).click();
  await go(page, "/tasks?view=everyone&status=unassigned");
  await page.getByRole("button", { name: /Refold the denim wall/ }).click();
  const task = sheet(page, "Refold the denim wall");
  await task.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Delete task" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete task?" });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Delete task" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByText("No unassigned tasks.")).toBeVisible();
  expect(await taskStates(seed.store)).not.toContain("Refold the denim wall:not_started");
});
