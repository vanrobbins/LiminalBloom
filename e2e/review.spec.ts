// The review queue (0.7.5 spec 8): a VM Worker sends a draft for review, a second worker in the live editor goes read-only,
// the VM Manager finds it on the Hub and on /planograms, sends it back with a note, the worker hears on the Hub, edits and
// sends again, the manager publishes, and Review history shows every round. Then a Quick Adjust sent and published, and a
// Withdraw that unlocks the editor. One store of its own (review-store.ts), three disposable people, the REAL development
// realtime Worker for the second worker's screen. Skipped without REALTIME_SIGNING_KEY and NEXT_PUBLIC_REALTIME_HOST.

import type { Page, TestInfo } from "@playwright/test";

import { clearAccounts } from "./account-store";
import { expect, hydrated, sizeOf, test } from "./fixtures";
import { newPerson, type Person } from "./invite-in-app-page";
import { addTee, closeSheet, mark, marked, openTable, startDraft, tile } from "./live-planogram-page";
import { storeOf } from "./live-planogram-store";
import "./map-store"; // loads .env.local, so the key check below sees it
import { becomeRole, joinAs, PANT, reviewStates, seedReviewStore, SLIM, type ReviewSeed } from "./review-store";

test.skip(!process.env.REALTIME_SIGNING_KEY || !process.env.NEXT_PUBLIC_REALTIME_HOST, "Needs the development realtime Worker (REALTIME_SIGNING_KEY, NEXT_PUBLIC_REALTIME_HOST).");
test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial", timeout: 90_000 });

const LIVE = { timeout: 15_000 };
const suffix = Math.random().toString(36).slice(2, 8);
const STORE = `Review Place ${suffix}`;
let manager: Person; // the store's creator, moved to VM Manager
let a: Person; // VM Worker who drafts and sends
let b: Person; // VM Worker in the same live editor
let seed: ReviewSeed;

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  manager = await newPerson(browser, testInfo, "Acct Tester", STORE);
  a = await newPerson(browser, testInfo, "Wren Worker");
  b = await newPerson(browser, testInfo, "Bea Second");
  const store = await storeOf(manager.email);
  seed = await seedReviewStore(store);
  await becomeRole(manager.email, store, "vm_manager");
  await joinAs(a.email, STORE, "vm_worker");
  await joinAs(b.email, STORE, "vm_worker");
  for (const p of [a, b]) {
    await p.page.goto("/home");
    await hydrated(p.page);
  }
  await openTable(a.page);
  await startDraft(a.page);
  await openTable(b.page);
  await expect(tile(b.page, "E2E High-Rise Pant")).toBeVisible();
});
test.afterAll(async () => {
  for (const p of [manager, a, b]) await p?.context.close().catch(() => {});
  await clearAccounts();
});

const banner = (page: Page) => page.getByTestId("review-banner");
const card = (page: Page, title: string) => page.getByRole("region", { name: title });
const editorUrl = () => `/planograms/${seed.fixtureId}`;
const adjustUrl = () => `/planograms/${seed.fixtureId}/adjust?product=${seed.pantId}`;

async function sendForReview(page: Page, note: string) {
  await page.getByRole("button", { name: "Send for review" }).click();
  const dialog = page.getByRole("dialog", { name: "Send for review?" });
  await dialog.getByRole("textbox", { name: "Note for the reviewer (optional)" }).fill(note);
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Moves one number of the tee and waits for the save. */
async function editTee(page: Page, field: string, values: string[], info: TestInfo) {
  const pencil = page.getByRole("button", { name: "Edit E2E Pocket Tee" });
  if (!(await pencil.isVisible())) await tile(page, "E2E Pocket Tee").click();
  await pencil.click();
  const input = page.getByLabel(field);
  const now = await input.inputValue();
  await input.fill(values.find((v) => Number(v) !== Number(now)) ?? values[0]);
  await input.press("Tab");
  await expect(page.locator("[data-panel-status]")).toHaveText("Saved", { timeout: 6000 });
  await closeSheet(page, "E2E Pocket Tee", info);
}

/** What the realtime token route gives this person for the planogram's room: "read" while a draft waits for review, "write" otherwise (the token's own claim). */
async function roomAccess(page: Page): Promise<string> {
  const origin = new URL(page.url()).origin;
  const reply = await page.request.post("/api/realtime/auth", { headers: { Origin: origin }, data: { room: `planogram:${seed.store}:${seed.fixtureId}` } });
  expect(reply.status()).toBe(200);
  const { token } = (await reply.json()) as { token: string };
  return (JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as { access: string }).access;
}

async function openEditor(page: Page) {
  await page.goto(editorUrl());
  await hydrated(page);
}

test("A sends the draft for review with a note, and B in the same live editor goes read-only without a reload", async () => {
  await addTee(a.page);
  await expect(tile(b.page, "E2E Pocket Tee")).toBeVisible(LIVE);
  await expect(b.page.getByRole("button", { name: "Add product" })).toBeVisible();
  await mark(b.page);
  await sendForReview(a.page, "Please check the tee");
  await expect(banner(a.page)).toHaveAttribute("data-state", "waiting");
  await expect(banner(a.page)).toContainText("Please check the tee");
  await expect(banner(a.page).getByRole("button", { name: "Withdraw" })).toBeVisible();
  await expect(banner(a.page).getByRole("button", { name: "Publish" })).toHaveCount(0);

  await expect(banner(b.page)).toHaveAttribute("data-state", "waiting", LIVE);
  await expect(banner(b.page)).toContainText("Sent for review by Wren Worker");
  expect(await marked(b.page), "B's page was not reloaded").toBe(true);
  await expect(b.page.getByRole("button", { name: "Add product" })).toHaveCount(0);
  await expect(b.page.getByRole("button", { name: "Send for review" })).toHaveCount(0);
  expect(await roomAccess(b.page), "the room gives a drafter read access while the draft waits").toBe("read");
  await tile(b.page, "E2E Pocket Tee").click();
  await expect(b.page.getByRole("button", { name: "Edit E2E Pocket Tee" })).toHaveCount(0);
  await expect(b.page.getByRole("button", { name: "Remove E2E Pocket Tee" })).toHaveCount(0);
  expect(await reviewStates(seed.store)).toEqual(["planogram:waiting"]);
});

test("Withdraw: the sender takes the draft back, the editor is editable again, and she sends it once more", async () => {
  const page = a.page;
  await banner(page).getByRole("button", { name: "Withdraw" }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add product" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send for review" })).toBeVisible();
  expect(await reviewStates(seed.store)).toEqual(["planogram:withdrawn"]);
  // The sender's withdraw reaches B through the room, with no reload; B's connection is made again with write access.
  await expect(b.page.getByRole("button", { name: "Add product" })).toBeVisible(LIVE);
  await expect(banner(b.page)).toHaveCount(0);
  expect(await roomAccess(b.page), "the room gives write access again after a withdraw").toBe("write");
  expect(await roomAccess(page), "and the sender's own connection too, with no reload").toBe("write");

  await sendForReview(page, "Please check the tee");
  await expect(banner(page)).toHaveAttribute("data-state", "waiting");
  expect(await reviewStates(seed.store)).toEqual(["planogram:withdrawn", "planogram:waiting"]);
});

test("the manager finds it on the Hub and in /planograms, and sends it back with a note", async () => {
  const page = manager.page;
  await page.goto("/home");
  await expect(page.getByRole("heading", { level: 1, name: "Hub" })).toBeVisible();
  await hydrated(page);
  await expect(card(page, "Waiting for review")).toContainText("Table 1");
  await expect(card(page, "Waiting for review").getByRole("link", { name: /All on Planograms/ })).toBeVisible();

  await page.goto("/planograms");
  await hydrated(page);
  const queue = page.getByTestId("review-queue");
  await expect(queue.getByRole("heading", { name: /^Waiting for review/ })).toContainText("(1)");
  await expect(queue.getByTestId("review-row")).toContainText("Wren Worker");
  await queue.getByTestId("review-row").click();
  await expect(page).toHaveURL(new RegExp(`/planograms/${seed.fixtureId}$`));
  await expect(banner(page)).toHaveAttribute("data-state", "waiting");
  await banner(page).getByRole("button", { name: "Request changes" }).click();
  const dialog = page.getByRole("dialog", { name: "Request changes" });
  await dialog.getByRole("textbox", { name: "What should change?" }).fill("Move the tee to the right");
  await dialog.getByRole("button", { name: "Request changes" }).click();
  await expect(banner(page)).toHaveAttribute("data-state", "changes_requested");
  expect(await reviewStates(seed.store)).toEqual(["planogram:withdrawn", "planogram:changes_requested"]);
});

test("A hears on the Hub and the banner, edits and sends again, and the manager publishes; history shows every round", async ({}, info) => {
  // The reviewer's request reaches B through the room even though the reviewer's connection is read-only: B edits again without a reload.
  await expect(b.page.getByRole("button", { name: "Add product" })).toBeVisible(LIVE);
  await expect(banner(b.page)).toHaveAttribute("data-state", "changes_requested", LIVE);
  await a.page.goto("/home");
  await hydrated(a.page);
  await expect(card(a.page, "Your drafts")).toContainText("Changes requested · Acct Tester");
  await card(a.page, "Your drafts").getByRole("link", { name: /Table 1/ }).click();
  await expect(banner(a.page)).toHaveAttribute("data-state", "changes_requested");
  await expect(banner(a.page)).toContainText("Move the tee to the right");
  await hydrated(a.page);
  await editTee(a.page, "From left (ft)", ["4", "3"], info);
  await sendForReview(a.page, "Moved it");
  await expect(banner(a.page)).toHaveAttribute("data-state", "waiting");

  const page = manager.page;
  await openEditor(page);
  await expect(banner(page)).toHaveAttribute("data-state", "waiting");
  await banner(page).getByRole("button", { name: "Publish" }).click();
  await page.getByRole("button", { name: /^Publish to / }).click();
  await expect(page.getByText("Version 1 published", { exact: true })).toBeVisible();
  expect(await reviewStates(seed.store)).toEqual(["planogram:withdrawn", "planogram:changes_requested", "planogram:published"]);

  await expect(page.getByText(/Version 1 · published/)).toBeVisible();
  await hydrated(page);
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Review history" }).click({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  const rounds = page.getByRole("dialog", { name: "Review history" }).getByTestId("review-round");
  await expect(rounds).toHaveCount(3);
  await expect(rounds.nth(0)).toContainText("Published as version 1");
  await expect(rounds.nth(0)).toContainText("Moved it");
  await expect(rounds.nth(1)).toContainText("Changes requested by Acct Tester · Move the tee to the right");
  await expect(rounds.nth(2)).toContainText("Withdrawn by Wren Worker");
});

test("Quick Adjust: the worker sends an adjustment and the manager publishes it from Compare", async ({}, info) => {
  const page = a.page;
  await page.goto(adjustUrl());
  const choices = page.getByRole("radiogroup", { name: "Replace with" });
  await expect(choices).toBeVisible();
  await hydrated(page);
  await choices.getByRole("radio", { name: new RegExp(`^${SLIM}`) }).click();
  await expect(page.locator("[data-panel-status]")).toHaveText("Saved");
  if (sizeOf(info) === "phone") {
    await page.getByRole("dialog").filter({ has: choices }).getByRole("button", { name: "Close" }).click();
  }
  // The worker's second tab sends it; the first tab has no room signal, so it learns on refocus (use-refresh-on-return), with no reload.
  const second = await a.context.newPage();
  await second.goto(`/planograms/${seed.fixtureId}/adjust`); // no ?product, so no panel (a modal on a phone) covers the Send button
  await hydrated(second);
  await sendForReview(second, "Pant sold out");
  await second.close();
  await page.evaluate(() => Object.assign(window, { keptThroughRefresh: true }));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(banner(page)).toHaveAttribute("data-state", "waiting", LIVE);
  expect(await page.evaluate(() => (window as { keptThroughRefresh?: boolean }).keptThroughRefresh)).toBe(true);

  const m = manager.page;
  await m.goto("/planograms");
  await hydrated(m);
  await expect(m.getByTestId("review-row")).toContainText("Quick Adjust");
  await m.getByTestId("review-row").click();
  await expect(m).toHaveURL(new RegExp(`/planograms/${seed.fixtureId}/adjust`));
  await expect(banner(m)).toHaveAttribute("data-state", "waiting");
  // Compare on the adjust page shows the change in words; while the draft waits the bar has no Publish, so the banner's Publish opens
  // the same Compare with the confirm button (spec 8).
  await m.locator("[data-adjust-bar]").getByRole("button", { name: "Compare" }).click();
  await expect(m.getByRole("dialog", { name: "Compare" })).toContainText(`${PANT} → ${SLIM}`);
  await m.keyboard.press("Escape");
  await banner(m).getByRole("button", { name: "Publish" }).click();
  await expect(m.getByRole("dialog", { name: /^Publish to / })).toContainText(`${PANT} → ${SLIM}`);
  await m.getByRole("button", { name: /^Publish to / }).click();
  await expect(m).toHaveURL(new RegExp(`/planograms/${seed.fixtureId}$`));
  await expect(m.locator('[data-adjustment="published"]')).toContainText("Quick Adjust · since");
  expect((await reviewStates(seed.store)).at(-1)).toBe("adjustment:published");
  await m.goto("/planograms");
  await expect(m.getByTestId("review-queue")).toHaveCount(0);
});
