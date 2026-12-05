// Sharing a personal schedule (0.8.4 spec 10): the owner shares with a confirmed second account as a viewer (read-only,
// under Shared with you), changes it to editor (can edit), removes it (404 for them), shares with an address that has no
// account yet (the row looks like any other; it attaches once that person signs up and confirms), and a sharee leaves. Two browser contexts, one per person.

import { expect, test, type Page } from "@playwright/test";

import { clearAccounts, clearMail, hydrated, newEmail, newPerson, SCHEDULE_APP, signUpConfirmed } from "./accounts";

test.describe.configure({ mode: "serial", timeout: 120_000 });

const worker = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const PLAN = "Shared plan";
const ownerEmail = newEmail();
const viewerEmail = newEmail();
const laterEmail = newEmail();
let owner: Page;
let viewer: Page;
let planPath = "";
const closers: { close: () => Promise<void> }[] = [];
const dialog = (page: Page) => page.getByRole("dialog");

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const size = testInfo.project.use.viewport!;
  for (const [who, address] of [["owner", ownerEmail], ["viewer", viewerEmail]] as const) {
    const person = await newPerson(browser, size);
    closers.push(person.context);
    await signUpConfirmed(person.page, address, who === "owner" ? "Olive Owner" : "Vic Viewer");
    if (who === "owner") owner = person.page;
    else viewer = person.page;
  }
  // The owner's schedule: one day with a time, a person and a block.
  await owner.goto(`${SCHEDULE_APP}/`);
  await hydrated(owner);
  await owner.getByRole("button", { name: "New schedule" }).click();
  await dialog(owner).getByLabel("Name").fill(PLAN);
  await dialog(owner).getByRole("button", { name: "Create" }).click();
  await owner.waitForURL(/\/s\/[0-9a-f-]{36}/);
  planPath = new URL(owner.url()).pathname;
  await owner.goto(`${SCHEDULE_APP}${planPath}?view=day`);
  await hydrated(owner);
  await owner.getByRole("button", { name: "Start blank" }).click();
  await owner.getByRole("button", { name: "Add time" }).click();
  await dialog(owner).getByRole("button", { name: "Done" }).click();
  await expect(dialog(owner)).toBeHidden();
  await owner.getByRole("button", { name: "Add person" }).click();
  await dialog(owner).getByLabel("Name", { exact: true }).fill("Guest Helper");
  await dialog(owner).getByRole("button", { name: "Done" }).click();
  await expect(dialog(owner)).toBeHidden();
  await owner.getByRole("button", { name: /^Add block for Guest Helper at / }).click();
  await dialog(owner).getByLabel("Label").fill("Refold");
  await dialog(owner).getByRole("button", { name: "Done" }).click();
  await expect(owner.getByRole("button", { name: /^Refold, / })).toBeVisible();
  await expect(owner.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
});

test.afterAll(async () => {
  for (const c of closers) await c.close().catch(() => {});
  await clearAccounts();
  await clearMail(`e2e_acct_${worker}_%`);
});

async function share(email: string, role: "Can edit" | "Can view") {
  await owner.goto(`${SCHEDULE_APP}${planPath}?view=day`);
  await hydrated(owner);
  await owner.getByRole("button", { name: `Share ${PLAN}` }).click();
  await owner.getByLabel("Email address to share with").fill(email);
  await dialog(owner).getByRole("button", { name: role, exact: true }).click();
  await dialog(owner).getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog(owner).getByRole("list", { name: "People with access" }).getByText(email)).toBeVisible();
}

test("shared as a viewer, it is under Shared with you and read-only", async () => {
  await share(viewerEmail, "Can view");
  await viewer.goto(`${SCHEDULE_APP}/`);
  await hydrated(viewer);
  const shared = viewer.getByRole("region", { name: "Shared with you" });
  await expect(shared.getByRole("link", { name: new RegExp(PLAN) })).toContainText("Can view");
  await shared.getByRole("link", { name: new RegExp(PLAN) }).click();
  await viewer.waitForURL(/\/s\//);
  await viewer.goto(`${SCHEDULE_APP}${planPath}?view=day`);
  await hydrated(viewer);
  await expect(viewer.getByRole("button", { name: /^Refold, / })).toBeVisible();
  await expect(viewer.getByRole("button", { name: "Add time" })).toHaveCount(0);
  await expect(viewer.getByRole("button", { name: /^Add block for/ })).toHaveCount(0);
  await expect(viewer.getByRole("button", { name: `Share ${PLAN}` })).toHaveCount(0);
  await expect(viewer.getByRole("button", { name: `Leave ${PLAN}` })).toBeVisible();
});

test("changed to editor, they can edit", async () => {
  await owner.getByLabel(`Role for ${viewerEmail}`).selectOption("editor");
  await expect(owner.getByLabel(`Role for ${viewerEmail}`)).toHaveValue("editor");
  await viewer.reload();
  await hydrated(viewer);
  await viewer.getByRole("button", { name: "Add time" }).click();
  await dialog(viewer).getByRole("button", { name: "Done" }).click();
  await expect(dialog(viewer)).toBeHidden();
  await expect(viewer.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
});

test("removed, the schedule is gone for them", async () => {
  await owner.getByRole("button", { name: `Remove ${viewerEmail}` }).click();
  await dialog(owner).getByRole("button", { name: "Remove", exact: true }).click();
  await expect(owner.getByText("Not shared with anyone yet.")).toBeVisible();
  // The page streams behind loading.tsx, so the status is already 200 when notFound() runs: the screen is the proof.
  await viewer.goto(`${SCHEDULE_APP}${planPath}`);
  await expect(viewer.getByText("That page does not exist.")).toBeVisible();
  await expect(viewer.getByText("Refold")).toHaveCount(0);
  await viewer.goto(`${SCHEDULE_APP}/`);
  await hydrated(viewer);
  await expect(viewer.getByText("Nothing has been shared with you yet.")).toBeVisible();
});

test("an address with no account looks the same as any share, then lands in the list once its person signs up and confirms; they can leave", async ({ browser }, testInfo) => {
  await share(laterEmail, "Can view");
  // A share to an address with no account looks exactly like one to an existing account: the row says nothing about which.
  const row = dialog(owner).getByRole("list", { name: "People with access" }).getByRole("listitem").filter({ hasText: laterEmail });
  await expect(row).toBeVisible();
  await expect(row.getByText(/waiting|no confirmed account|no account/i)).toHaveCount(0);

  const later = await newPerson(browser, testInfo.project.use.viewport!);
  closers.push(later.context);
  await signUpConfirmed(later.page, laterEmail, "Lee Later");
  await later.page.goto(`${SCHEDULE_APP}/`);
  await hydrated(later.page);
  await later.page.getByRole("region", { name: "Shared with you" }).getByRole("link", { name: new RegExp(PLAN) }).click();
  await later.page.waitForURL(/\/s\//);
  await hydrated(later.page);
  await later.page.getByRole("button", { name: `Leave ${PLAN}` }).click();
  await dialog(later.page).getByRole("button", { name: "Leave schedule" }).click();
  await later.page.waitForURL(`${SCHEDULE_APP}/`);
  await expect(later.page.getByText("Nothing has been shared with you yet.")).toBeVisible();
});

test("the owner's list shows the schedule as theirs", async () => {
  await owner.goto(`${SCHEDULE_APP}/`);
  await hydrated(owner);
  await expect(owner.getByRole("region", { name: "Your schedules" }).getByRole("link", { name: new RegExp(PLAN) })).toContainText("Owner");
});
