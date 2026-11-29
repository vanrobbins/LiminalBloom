// In-app invitations (0.7.2a, spec 5 and 7): an invitation sent to an email that already has an account
// shows in that account (Home, Account, /welcome) with Accept and Decline; the link page has Decline too;
// the inviter sees a declined row and can remove it; the switch in Account turns the listing off.
// Everyone here is a disposable @example.test sign-up (account-store.ts); the manager's store is theirs alone.

import { clearAccounts } from "./account-store";
import { currentStore, expect, hydrated, switchStore, test } from "./fixtures";
import { inviteAs, inviteeRow, invitationsSwitch, newPerson, openAccount, type Person } from "./invite-in-app-page";
import { openPeople } from "./invite-page";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

const suffix = Math.random().toString(36).slice(2, 8);
const PLACE = `Bloom Place ${suffix}`;
let manager: Person;
let ana: Person; // accepts from Home
let ben: Person; // declines from the link
let cy: Person; // turns the listing off
let dee: Person; // no store: /welcome
let eve: Person; // no store: turns the listing off on /welcome

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  manager = await newPerson(browser, testInfo, "Acct Tester", PLACE);
  ana = await newPerson(browser, testInfo, "Ana", `Ana Shop ${suffix}`);
  ben = await newPerson(browser, testInfo, "Ben", `Ben Shop ${suffix}`);
  cy = await newPerson(browser, testInfo, "Cy", `Cy Shop ${suffix}`);
  dee = await newPerson(browser, testInfo, "Dee");
  eve = await newPerson(browser, testInfo, "Eve");
});
test.afterAll(async () => {
  for (const person of [manager, ana, ben, cy, dee, eve]) await person?.context.close();
  await clearAccounts();
});

const forYou = (page: Person["page"]) => page.getByRole("heading", { name: "Invitations for you" });

test("an invitation to an existing account is on its Home; Accept joins the store and the manager sees the person", async () => {
  await inviteAs(manager.page, ana.email);
  await ana.page.goto("/home");
  // Ana has a store, so this is Home itself and not /welcome.
  await expect(ana.page).toHaveURL(/\/home$/);
  await expect(forYou(ana.page)).toBeVisible();
  const row = ana.page.getByRole("listitem").filter({ hasText: PLACE });
  await expect(row).toContainText("Sales Associate");
  await ana.page.getByRole("button", { name: `Accept ${PLACE}` }).click();
  await expect(forYou(ana.page)).toHaveCount(0);
  await hydrated(ana.page);
  await switchStore(ana.page, PLACE);
  await expect(currentStore(ana.page)).toHaveAttribute("data-store-current", PLACE);

  await openPeople(manager.page);
  await expect(manager.page.getByRole("listitem").filter({ hasText: "Ana" }).first()).toBeVisible();
  await expect(inviteeRow(manager.page, ana.email).getByRole("button", { name: /(Cancel|Remove) invitation/ })).toHaveCount(0);
});

test("the link page: Keep changes nothing, Decline is confirmed, the manager sees Declined with only Remove, and can invite again", async () => {
  const id = await inviteAs(manager.page, ben.email);
  const { page } = ben;
  await page.goto(`/invite/${id}`);
  await hydrated(page);
  await expect(page.getByRole("button", { name: "Accept invitation" })).toBeVisible();

  await page.getByRole("button", { name: "Decline", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `Decline the invitation to ${PLACE}?` });
  await expect(dialog).toContainText("They can invite you again.");
  await dialog.getByRole("button", { name: "Keep" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Accept invitation" })).toBeVisible();
  await openPeople(manager.page);
  await expect(inviteeRow(manager.page, ben.email)).not.toContainText("Declined");

  await page.getByRole("button", { name: "Decline", exact: true }).click();
  await dialog.getByRole("button", { name: "Decline", exact: true }).click();
  // The visible line takes focus; the same words are also in the screen-reader live region.
  await expect(page.locator("p[tabindex='-1']").filter({ hasText: /You declined/ })).toBeFocused();
  await expect(page.getByRole("button", { name: "Accept invitation" })).toHaveCount(0);

  await openPeople(manager.page);
  const row = inviteeRow(manager.page, ben.email);
  await expect(row).toContainText("Declined");
  await expect(manager.page.getByRole("button", { name: `Copy link for ${ben.email}` })).toHaveCount(0);
  await row.getByRole("button").click();
  await expect(inviteeRow(manager.page, ben.email)).toHaveCount(0);

  await inviteAs(manager.page, ben.email);
  await expect(manager.page.getByRole("button", { name: `Copy link for ${ben.email}` })).toBeVisible();
});

test("Show invitations in my account off: nothing on Home or in Account's list; on again: it is back in Account", async () => {
  await openAccount(cy.page);
  await expect(invitationsSwitch(cy.page)).toBeChecked();
  await invitationsSwitch(cy.page).click();
  await expect(invitationsSwitch(cy.page)).not.toBeChecked();
  await expect(cy.page.getByText("Saved")).toBeVisible();

  await inviteAs(manager.page, cy.email);
  await cy.page.goto("/home");
  await hydrated(cy.page);
  await expect(cy.page).toHaveURL(/\/home$/);
  await expect(forYou(cy.page)).toHaveCount(0);
  await openAccount(cy.page);
  // Cy has a store, so Account is not redirected to /welcome.
  await expect(cy.page).toHaveURL(/\/account$/);
  await expect(cy.page.getByText("No invitations right now.")).toBeVisible();
  await expect(cy.page.getByRole("button", { name: `Accept ${PLACE}` })).toHaveCount(0);

  await invitationsSwitch(cy.page).click();
  await expect(cy.page.getByRole("button", { name: `Accept ${PLACE}` })).toBeVisible();
});

test("/welcome: a person with no store can turn the listing off and back on there", async () => {
  await eve.page.goto("/welcome");
  await hydrated(eve.page);
  await expect(eve.page).toHaveURL(/\/welcome$/);
  await invitationsSwitch(eve.page).click();
  await expect(eve.page.getByText("Saved")).toBeVisible();

  await inviteAs(manager.page, eve.email);
  await eve.page.goto("/welcome");
  await hydrated(eve.page);
  await expect(eve.page.getByText("In-app invitations are off. Invitations reach you only by a link someone sends you.")).toBeVisible();
  await expect(eve.page.getByRole("button", { name: `Accept ${PLACE}` })).toHaveCount(0);

  await invitationsSwitch(eve.page).click();
  await expect(eve.page.getByRole("button", { name: `Accept ${PLACE}` })).toBeVisible();
  await expect(eve.page).toHaveURL(/\/welcome$/);
});

test("/welcome: a person with no store sees the invitation and accepts it there", async () => {
  await inviteAs(manager.page, dee.email);
  await dee.page.goto("/welcome");
  await expect(forYou(dee.page)).toBeVisible();
  await dee.page.getByRole("button", { name: `Accept ${PLACE}` }).click();
  await dee.page.waitForURL("**/home");
  await expect(forYou(dee.page)).toHaveCount(0);
  await openPeople(dee.page);
  await expect(dee.page.getByRole("listitem").filter({ hasText: "(you)" })).toContainText("Dee");
});
