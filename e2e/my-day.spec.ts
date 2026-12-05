// My Day (0.8.3 spec §7): a worker on today's schedule sees her blocks in order with the Now chip, the people she is with and
// her tasks; ticks her own after the confirm; the manager's task is disabled in words; the Hub opens to VM with the My Day
// card above search and a Floor/VM toggle; a person whose only block is later opens to Floor; a Sales Associate who is not on
// today's schedule reads it in words, with her next day. The store is put in a time zone where it is mid-day now
// (schedule-store.ts), so nothing shifts near midnight. Rows are written straight to the database as the owner.

import type { Page } from "@playwright/test";

import { clearAccounts } from "./account-store";
import { expect, hydrated, test } from "./fixtures";
import { newPerson, type Person } from "./invite-in-app-page";
import { storeOf } from "./live-planogram-store";
import "./map-store"; // loads .env.local
import { becomeRole, joinAs } from "./review-store";
import { joinAsAssociate, nameOf, seedMyDayStore, type MyDaySeed } from "./schedule-store";
import { taskStates } from "./tasks-store";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial", timeout: 90_000 });

const suffix = Math.random().toString(36).slice(2, 8);
const STORE = `My Day Place ${suffix}`;
let manager: Person; // the store's creator, moved to VM Manager
let worker: Person;
let later: Person; // a VM Worker whose only block starts after now
let associate: Person; // a Sales Associate, on tomorrow's schedule only
let seed: MyDaySeed;
let store = "";
let managerName = "";

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  manager = await newPerson(browser, testInfo, "Acct Tester", STORE);
  worker = await newPerson(browser, testInfo, "Wren Worker");
  later = await newPerson(browser, testInfo, "Lou Later");
  associate = await newPerson(browser, testInfo, "Sal Associate");
  store = await storeOf(manager.email);
  await becomeRole(manager.email, store, "vm_manager");
  await joinAs(worker.email, STORE, "vm_worker");
  await joinAs(later.email, STORE, "vm_worker");
  await joinAsAssociate(associate.email, STORE);
  seed = await seedMyDayStore(store, { worker: worker.email, manager: manager.email, other: later.email, associate: associate.email });
  managerName = await nameOf(manager.email);
});
test.afterAll(async () => {
  for (const p of [manager, worker, later, associate]) await p?.context.close().catch(() => {});
  await clearAccounts();
});

async function go(page: Page, url: string) {
  await page.goto(url);
  await hydrated(page);
}

test("the Hub opens to VM in the worker's window: the toggle, and My Day above search", async () => {
  const page = worker.page;
  await go(page, "/home");
  const toggle = page.getByRole("radiogroup", { name: "Hub view" }).or(page.getByRole("group", { name: "Hub view" }));
  await expect(toggle).toBeVisible();
  const card = page.getByRole("region", { name: "My Day" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Refold denim");
  await expect(card.getByText("Now", { exact: true })).toBeVisible();
  const search = page.getByRole("search");
  const cardBox = (await card.boundingBox())!;
  const searchBox = (await search.boundingBox())!;
  expect(cardBox.y, "the card sits above the search").toBeLessThan(searchBox.y);

  await toggle.getByText("Floor", { exact: true }).click();
  await expect(page).toHaveURL(/\/home\?view=floor/);
  await expect(page.getByRole("search")).toBeVisible();
  await expect.poll(async () => (await page.getByRole("region", { name: "My Day" }).boundingBox())!.y > (await page.getByRole("search").boundingBox())!.y, "search first on Floor").toBe(true);
  await toggle.getByText("VM", { exact: true }).click();
  await expect(page).toHaveURL(/\/home\?view=vm/);
  await expect(page.getByRole("region", { name: "My Day" })).toBeVisible();
});

test("a person whose only block starts later opens to Floor, with the toggle", async () => {
  const page = later.page;
  await go(page, "/home");
  await expect(page.getByRole("radiogroup", { name: "Hub view" }).or(page.getByRole("group", { name: "Hub view" }))).toBeVisible();
  await expect(page.getByRole("search")).toBeVisible();
  await expect.poll(async () => (await page.getByRole("region", { name: "My Day" }).boundingBox())!.y > (await page.getByRole("search").boundingBox())!.y, "search first on Floor").toBe(true);
  await go(page, "/home?view=vm");
  await expect(page.getByRole("region", { name: "My Day" })).toContainText("Stockroom bins");
});

test("the page lists both blocks in order with Now on the first, who she is with, and her tasks", async () => {
  const page = worker.page;
  await go(page, "/home");
  await page.getByRole("region", { name: "My Day" }).getByRole("link", { name: "Open My Day" }).click();
  await expect(page).toHaveURL(/\/my-day$/);
  await expect(page.getByRole("heading", { level: 1, name: "My Day" })).toBeVisible();
  await hydrated(page);
  const blocks = page.getByRole("list", { name: "Blocks" }).locator("[data-block]");
  await expect(blocks).toHaveCount(2);
  await expect(blocks.nth(0)).toContainText("Refold denim");
  await expect(blocks.nth(0).getByText("Now", { exact: true })).toBeVisible();
  await expect(blocks.nth(0)).toContainText(`With ${managerName}`);
  await expect(blocks.nth(1)).toContainText("Window refresh");
  await expect(blocks.nth(1)).toContainText("On your own");
  await expect(blocks.nth(1).getByText("Now", { exact: true })).toHaveCount(0);
  await expect(blocks.nth(0).getByRole("checkbox", { name: `Mark ${seed.own} complete` })).toBeEnabled();
  await expect(page.getByRole("heading", { name: "Not on the schedule" })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(seed.unlinked) })).toBeVisible();
});

test("her own task is ticked after the confirm; the manager's is disabled in words", async () => {
  const page = worker.page;
  await go(page, "/my-day");
  const theirs = page.getByRole("checkbox", { name: `Mark ${seed.others} complete` });
  await expect(theirs).toBeDisabled();
  await expect(page.getByText(`${managerName.split(" ")[0]}'s task`)).toBeVisible();

  const own = page.getByRole("checkbox", { name: `Mark ${seed.own} complete` });
  await own.click();
  const confirm = page.getByRole("dialog", { name: "Mark complete?" });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Mark complete" }).click();
  await expect(confirm).toBeHidden();
  await expect(own).toBeChecked();
  await expect(own).toBeDisabled();
  expect((await taskStates(store)).sort()).toEqual([`${seed.own}:complete`, `${seed.unlinked}:not_started`, `${seed.others}:not_started`].sort());
  await page.reload();
  await hydrated(page);
  await expect(page.getByRole("checkbox", { name: `Mark ${seed.own} complete` })).toBeChecked();
});

test("Full schedule opens the day, and the schedule's My Day button comes back", async () => {
  const page = worker.page;
  await go(page, "/my-day");
  await page.getByRole("link", { name: "Full schedule" }).click();
  await expect(page).toHaveURL(new RegExp(`/schedule\\?view=day&day=${seed.today}`));
  await expect(page.getByRole("heading", { level: 1, name: "Schedule" })).toBeVisible();
  await hydrated(page);
  await page.getByRole("link", { name: "My Day" }).click();
  await expect(page).toHaveURL(new RegExp(`/my-day\\?day=${seed.today}`));
  await expect(page.getByRole("heading", { level: 1, name: "My Day" })).toBeVisible();
});

test("a Sales Associate who is not on today's schedule reads it in words, with her next day, and has no toggle or card", async () => {
  const page = associate.page;
  await go(page, "/home");
  await expect(page.getByRole("search")).toBeVisible();
  await expect(page.getByRole("region", { name: "My Day" })).toHaveCount(0);
  await expect(page.getByText("Hub view", { exact: true })).toHaveCount(0);

  await go(page, "/my-day");
  await expect(page.getByText("You're not on the VM schedule today.")).toBeVisible();
  await expect(page.getByText(/Your next day is/)).toContainText("starting at 9:00 AM");
  await page.getByRole("link", { name: "Full schedule" }).waitFor();
  await page.getByText(/Your next day is/).getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/my-day\\?day=${seed.tomorrow}`));
  await expect(page.getByText("Opening set")).toBeVisible();
});
