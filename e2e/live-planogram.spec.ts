// Live co-editing of a planogram draft (0.7.2b spec 4, 5 and 7): two people in one store, each in a browser of
// their own, both on Table 1's editor, through the REAL development realtime Worker. A change one person has
// saved shows on the other's screen without a reload; two edits to different products both land; two to the same
// product leave the loser told and both screens on the winner; "Also here" names the other person with their
// status; People shows them online while they are on the editor; closing the page takes them out of Also here.
// Skipped without REALTIME_SIGNING_KEY and NEXT_PUBLIC_REALTIME_HOST (the token route and the client need them). Both people are disposable @example.test
// accounts (account-store.ts); the store is theirs alone, so nothing here touches another spec's data.
// Selection outlines and the status picker work by tap or click, so everything runs at all three sizes.

import { clearAccounts } from "./account-store";
import { joinStore } from "./company-store";
import { expect, hydrated, test } from "./fixtures";
import { newPerson, type Person } from "./invite-in-app-page";
import { alsoHere, addTee, change, changeToOther, currentValue, mark, marked, openTable, setStatus, startDraft, tile, where } from "./live-planogram-page";
import { seedLiveStore, storeOf } from "./live-planogram-store";
import "./map-store"; // loads .env.local, so the key check below sees it

test.skip(!process.env.REALTIME_SIGNING_KEY || !process.env.NEXT_PUBLIC_REALTIME_HOST, "Needs the development realtime Worker (REALTIME_SIGNING_KEY, NEXT_PUBLIC_REALTIME_HOST).");
test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial", timeout: 90_000 });

const LIVE = { timeout: 15_000 };
const suffix = Math.random().toString(36).slice(2, 8);
const STORE = `Live Place ${suffix}`;
let a: Person; // the store's manager: makes the draft
let b: Person; // a second Store Manager, joined behind the scenes

test.beforeAll(async ({ browser }, testInfo) => {
  const info = testInfo;
  test.setTimeout(300_000);
  a = await newPerson(browser, testInfo, "Acct Tester", STORE);
  b = await newPerson(browser, testInfo, "Bea Second");
  await seedLiveStore(await storeOf(a.email));
  await joinStore(b.email, STORE, "store_manager");
  await b.page.goto("/home");
  await hydrated(b.page);
  await openTable(a.page);
  await startDraft(a.page);
  await openTable(b.page);
  await expect(tile(b.page, "E2E High-Rise Pant")).toBeVisible();
  await addTee(a.page);
  await expect(tile(b.page, "E2E Pocket Tee")).toBeVisible(LIVE);
  // The pant goes to the right end (4-6 ft) once, so every case starts with the tee free to move and the pant out of its way.
  await change(a.page, "E2E High-Rise Pant", "From left (ft)", "4", info);
  await expect.poll(async () => (await where(b.page, "E2E High-Rise Pant")).x, LIVE).toBeGreaterThan(0);
});
test.afterAll(async () => {
  for (const person of [a, b]) await person?.context.close().catch(() => {});
  await clearAccounts();
});

/** Both screens agree on where a product is, and it is not where it was. */
async function bothAt(product: string, was: { x: number; y: number }) {
  await expect
    .poll(async () => {
      const [pa, pb] = [await where(a.page, product), await where(b.page, product)];
      return pa.x === pb.x && pa.y === pb.y && (pa.x !== was.x || pa.y !== was.y);
    }, LIVE)
    .toBe(true);
}

test("a change A saves shows on B's screen without a reload", async ({}, info) => {
  await mark(b.page);
  const url = b.page.url();
  const was = await where(b.page, "E2E High-Rise Pant");
  await changeToOther(a.page, "E2E High-Rise Pant", "From back (ft)", ["1", "0"], info);
  await expect.poll(async () => (await where(b.page, "E2E High-Rise Pant")).y, LIVE).not.toBe(was.y);
  await bothAt("E2E High-Rise Pant", was);
  expect(await marked(b.page), "B's page was not reloaded").toBe(true);
  expect(b.page.url()).toBe(url);
});

test("A and B edit different products and both changes land on both screens", async ({}, info) => {
  const pant = await where(a.page, "E2E High-Rise Pant");
  const tee = await where(a.page, "E2E Pocket Tee");
  // Both at the same moment, neither waiting for the other: the server runs the later save again against the fresh draft.
  await Promise.all([
    changeToOther(a.page, "E2E High-Rise Pant", "From back (ft)", ["0", "1"], info),
    changeToOther(b.page, "E2E Pocket Tee", "From back (ft)", ["1", "0"], info),
  ]);
  await bothAt("E2E High-Rise Pant", pant);
  await bothAt("E2E Pocket Tee", tee);
});

test("both edit the same product: the loser is told, and both screens show the winner", async ({}, info) => {
  const was = await where(a.page, "E2E Pocket Tee");
  const now = await currentValue(a.page, "E2E Pocket Tee", "From left (ft)", info);
  // B's save is held on its way while A's goes through and wins; B's screen waits to take the doc in until its save is answered.
  // Two different values, neither what the field holds now, so both are real changes to the same placement whatever ran before.
  const [mineValue, theirValue] = ["1", "0", "2"].filter((v) => Number(v) !== now);
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  let arrived!: () => void;
  const heldRequest = new Promise<void>((resolve) => (arrived = resolve));
  await b.context.route("**/*", async (route) => {
    if (!held && route.request().method() === "POST" && route.request().headers()["next-action"]) {
      held = true;
      arrived();
      await gate;
    }
    await route.continue();
  });
  try {
    const mine = change(b.page, "E2E Pocket Tee", "From left (ft)", mineValue, info).catch(() => {});
    await heldRequest;
    await change(a.page, "E2E Pocket Tee", "From left (ft)", theirValue, info);
    release();
    await mine;
  } finally {
    release();
    await b.context.unroute("**/*");
  }
  await expect(b.page.getByText("Changed on another device").first()).toBeVisible(LIVE);
  // B's refused change left its sheet open on a phone: it hides the page, so close it before comparing screens.
  const sheet = b.page.getByRole("dialog", { name: "E2E Pocket Tee" });
  if (await sheet.isVisible()) await sheet.getByRole("button", { name: "Close" }).click();
  const after = await where(a.page, "E2E Pocket Tee");
  expect(after.x).not.toBe(was.x);
  await expect.poll(async () => (await where(b.page, "E2E Pocket Tee")).x, LIVE).toBe(after.x);
});

const ana = (status: string) => `Acct Tester, ${status}`;

test("B sees A in Also here with A's status, and on People as online while A is on the editor", async ({}, info) => {
  await expect(alsoHere(b.page).getByRole("img", { name: ana("Online") })).toBeVisible(LIVE);
  // People: A is on the editor, which counts as online there.
  await b.page.goto("/store");
  await hydrated(b.page);
  const row = b.page.getByRole("listitem").filter({ hasText: "Acct Tester" });
  await expect(row.locator('[data-presence="online"]')).toBeVisible(LIVE);
  await openTable(b.page);

  await setStatus(a.page, "Away", info);
  await expect(alsoHere(b.page).getByRole("img", { name: ana("Away") })).toBeVisible(LIVE);
  await setStatus(a.page, "Do not disturb", info);
  await expect(alsoHere(b.page).getByRole("img", { name: ana("Do not disturb") })).toBeVisible(LIVE);
  await setStatus(a.page, "Online", info);
  await expect(alsoHere(b.page).getByRole("img", { name: ana("Online") })).toBeVisible(LIVE);
});

test("the tile A selects shows B an outline with A's initials", async () => {
  // Beside the grid the last edit leaves the tile selected, and a second tap would not select it again.
  if (!(await a.page.getByRole("button", { name: "Remove E2E Pocket Tee" }).isVisible())) await tile(a.page, "E2E Pocket Tee").click();
  await expect(a.page.getByRole("button", { name: "Remove E2E Pocket Tee" })).toBeVisible();
  const outline = b.page.locator("[data-peer-selection]");
  await expect(outline.getByText("A", { exact: true })).toBeVisible(LIVE);
  await expect(outline.locator("[data-peer]")).toHaveCount(1);
});

test("A closes the page and B sees A leave Also here", async () => {
  await expect(alsoHere(b.page).getByRole("img", { name: /^Acct Tester, / })).toBeVisible(LIVE);
  await a.context.close();
  await expect(alsoHere(b.page).getByRole("img", { name: /^Acct Tester, / })).toHaveCount(0, { timeout: 30_000 });
});
