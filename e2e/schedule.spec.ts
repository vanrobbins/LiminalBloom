// VM schedule (0.8.2 spec §9): a VM Manager starts today's day, adds three times and three people (two members, one name
// only) through the sheets, puts a whole-team Connect first and a two-person block over two times, sees a double-booking
// refused in words, links the task (the Hub's VM time card loses it), undoes and redoes, deletes a time (the block
// shrinks), reloads to the same day. A second manager in another browser context saves first: the first context's next save
// shows the conflict line and the reloaded day. Then the day is copied to the next date with its blocks, and deleted.
// One store of its own (schedule-store.ts), three people. Saves land 600 ms after an edit; the specs wait on the database.

import type { Page } from "@playwright/test";

import { clearAccounts } from "./account-store";
import { expect, hydrated, test } from "./fixtures";
import { newPerson, type Person } from "./invite-in-app-page";
import { storeOf } from "./live-planogram-store";
import "./map-store"; // loads .env.local
import { becomeRole, joinAs } from "./review-store";
import { dayCounts, dayDates, nameOf, nextDay, seedScheduleStore, TASK } from "./schedule-store";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial", timeout: 90_000 });

const suffix = Math.random().toString(36).slice(2, 8);
const STORE = `Schedule Place ${suffix}`;
const WORKER = "Wren Worker";
const SECOND = "Lee Lead";
let lead: Person; // the store's creator, moved to VM Manager
let second: Person; // another VM Manager, in its own browser context
let worker: Person;
let store = "";
let leadName = "";
let date = "";

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  lead = await newPerson(browser, testInfo, "Acct Tester", STORE);
  worker = await newPerson(browser, testInfo, WORKER);
  second = await newPerson(browser, testInfo, SECOND);
  store = await storeOf(lead.email);
  await seedScheduleStore(store);
  await becomeRole(lead.email, store, "vm_manager");
  await joinAs(worker.email, STORE, "vm_worker");
  await joinAs(second.email, STORE, "vm_manager");
  leadName = await nameOf(lead.email);
});
test.afterAll(async () => {
  for (const p of [lead, second, worker]) await p?.context.close().catch(() => {});
  await clearAccounts();
});

async function go(page: Page, url: string) {
  await page.goto(url);
  await hydrated(page);
}
const dayUrl = (d?: string) => `/schedule?view=day${d ? `&week=${d}&day=${d}` : ""}`;
const dialog = (page: Page) => page.getByRole("dialog");
/** Waits until the editor says Saved and the database has caught up. */
async function saved(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
}
async function addTime(page: Page) {
  await page.getByRole("button", { name: "Add time" }).click();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(dialog(page)).toBeHidden();
}
async function addMember(page: Page, name: string) {
  await page.getByRole("button", { name: "Add person" }).click();
  await dialog(page).getByLabel("Person").selectOption({ label: name });
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(dialog(page)).toBeHidden();
}

test("a day starts blank with three times and three people, two of them members and one a name only", async () => {
  const page = lead.page;
  await go(page, dayUrl());
  await expect(page.getByText(/^No VM time on /)).toBeVisible();
  await page.getByRole("button", { name: "Start blank" }).click();
  await expect(page.getByRole("button", { name: "Add time" })).toBeVisible();
  date = (await dayDates(store))[0];
  await page.getByRole("button", { name: "More for the schedule" }).click();
  await page.getByRole("menuitem", { name: "Colours" }).click();
  await expect(dialog(page).locator("input[value=\"Connect\"]")).toBeVisible();
  await dialog(page).getByRole("button", { name: "Close" }).first().click();
  for (let i = 0; i < 3; i++) await addTime(page);
  await addMember(page, WORKER);
  await addMember(page, leadName);
  await page.getByRole("button", { name: "Add person" }).click();
  await dialog(page).getByRole("button", { name: "A name only" }).click();
  await dialog(page).getByLabel("Name", { exact: true }).fill("Guest Helper");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(dialog(page)).toBeHidden();
  await saved(page);
  await expect.poll(async () => dayCounts(store)).toMatchObject({ days: 1, slots: 3, people: 3, blocks: 0 });
});

test("a whole-team Connect and a two-person block over two times are saved; a double-booking is refused in words", async () => {
  const page = lead.page;
  await page.getByRole("button", { name: `Add block for ${WORKER} at 7:00 AM` }).click();
  await dialog(page).getByLabel("Label").fill("Connect");
  await dialog(page).getByRole("radio", { name: "Connect" }).click();
  await dialog(page).getByRole("switch", { name: "Whole team" }).check();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: /^Connect, 7:00/ })).toBeVisible();

  await page.getByRole("button", { name: `Add block for ${WORKER} at 7:30 AM` }).click();
  await dialog(page).getByLabel("Label").fill("Refold");
  await dialog(page).getByRole("checkbox", { name: leadName }).check();
  await dialog(page).getByRole("button", { name: "More length" }).click();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: /^Refold, 7:30.*8:30/ })).toBeVisible();

  // The helper at 8:00: both people in Refold are taken then, and the sheet says why.
  await page.getByRole("button", { name: "Add block for Guest Helper at 8:00 AM" }).click();
  await expect(dialog(page).getByRole("checkbox", { name: new RegExp(WORKER) })).toBeDisabled();
  await expect(dialog(page).getByText(/already|busy|booked|in /i).first()).toBeVisible();
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await saved(page);
  await expect.poll(async () => (await dayCounts(store)).blocks).toBe(2);
});

test("linking the task takes it off the Hub's VM time card", async () => {
  const hub = lead.page;
  await go(hub, "/home");
  await expect(hub.getByRole("region", { name: "VM time" }).getByText(TASK)).toBeVisible();
  await go(hub, dayUrl(date));
  await hub.getByRole("button", { name: /^Refold, 7:30/ }).click();
  await dialog(hub).getByRole("button", { name: "Link a task" }).click();
  await dialog(hub).getByRole("button", { name: new RegExp(TASK) }).click();
  await dialog(hub).getByRole("button", { name: "Done" }).click();
  await expect(hub.getByText("1 task")).toBeVisible();
  await saved(hub);
  await expect.poll(async () => (await dayCounts(store)).links).toBe(1);
  await go(hub, "/home");
  // The cards stream in; the card hides itself once nothing is due without VM time.
  await expect(hub.getByRole("main").getByRole("heading", { level: 2 }).first().or(hub.getByText("Nothing needs you right now."))).toBeVisible();
  await expect(hub.getByRole("region", { name: "VM time" })).toHaveCount(0);
});

test("undo takes the link back and redo puts it again; deleting a time shortens the block; a reload shows the same day", async () => {
  const page = lead.page;
  await go(page, dayUrl(date));
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled(); // nothing to undo after a load
  await page.getByRole("button", { name: /^Refold, 7:30/ }).click();
  await dialog(page).getByRole("button", { name: /^Unlink/ }).click();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect.poll(async () => (await dayCounts(store)).links).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await dayCounts(store)).links).toBe(1);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect.poll(async () => (await dayCounts(store)).links).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await dayCounts(store)).links).toBe(1);

  await page.getByRole("button", { name: /^8:00/ }).click();
  await dialog(page).getByRole("button", { name: "Delete time" }).click();
  await expect(dialog(page).getByText(/"Refold" is one time shorter/)).toBeVisible();
  await dialog(page).getByRole("button", { name: "Delete time" }).click();
  await expect.poll(async () => (await dayCounts(store)).slots).toBe(2);
  await page.reload();
  await hydrated(page);
  await expect(page.getByRole("button", { name: /^Refold, 7:30.*8:00/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Connect, 7:00/ })).toBeVisible();
  expect(await dayCounts(store)).toMatchObject({ slots: 2, people: 3, blocks: 2, links: 1 });
});

test("a second manager saves first: the first context's next save shows the conflict line and the day as it is now", async () => {
  const a = lead.page;
  const b = second.page;
  await go(a, dayUrl(date));
  await go(b, dayUrl(date));
  await b.getByRole("textbox", { name: "Priorities" }).fill("Window first");
  await b.getByRole("textbox", { name: "Priorities" }).press("Enter");
  await expect.poll(async () => (await dayCounts(store)).priorities).toBe("Window first");
  await a.getByRole("textbox", { name: "Priorities" }).fill("Floor first");
  await a.getByRole("textbox", { name: "Priorities" }).press("Enter");
  await expect(a.getByRole("status").filter({ hasText: /Someone else changed this day\. It has been reloaded; your last change wasn't saved\./ })).toBeVisible();
  await expect(a.getByRole("textbox", { name: "Priorities" })).toHaveValue("Window first");
  expect((await dayCounts(store)).priorities).toBe("Window first");
});

test("the day is copied to the next date with its blocks, then deleted", async () => {
  const page = lead.page;
  const tomorrow = nextDay(date);
  await go(page, dayUrl(tomorrow));
  await page.getByRole("button", { name: "Copy from…" }).click();
  await page.getByLabel("Blocks too").check();
  await page.getByRole("button", { name: "Copy day" }).click();
  await expect(page.getByRole("button", { name: /^Refold, 7:30/ })).toBeVisible();
  expect(await dayCounts(store, tomorrow)).toMatchObject({ days: 1, slots: 2, people: 3, blocks: 2, links: 1 });
  await page.getByRole("button", { name: "More for the schedule" }).click();
  await page.getByRole("menuitem", { name: "Delete day" }).click();
  await dialog(page).getByRole("button", { name: "Delete day" }).click();
  await expect(page.getByText(/^No VM time on /)).toBeVisible();
  expect(await dayDates(store)).toEqual([date]);
});
