// The email flows (0.8.4a spec 10) in outbox mode: every mail is a row the helper reads (mail-outbox.ts).
// Resend-only behaviour (sign-in refused until confirmed) cannot run here and is covered by the unit tests.
// Disposable accounts with a store of their own (account-store.ts).

import { clearAccounts, newEmail, otherDevice, PASSWORD, signInOnScreen, signUpWithStore } from "./account-store";
import { clearMail, codeOf, confirmByMail, linkOf, mailCount, waitForMail } from "./mail-outbox";
import { expect, hydrated, test } from "./fixtures";
import { invite, openPeople, signUp, visitor } from "./invite-page";
import { freshAddress, signInToCodePage, turnOnOnScreen } from "./two-factor-screens";
import { sql } from "./map-store";

test.use({ storageState: { cookies: [], origins: [] }, allowedConsoleError: /40[0-9]|42[0-9]|Failed to load resource/ });
test.setTimeout(120_000);
test.describe.configure({ mode: "serial" });

const worker = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
test.afterAll(async () => {
  await clearAccounts();
  await clearMail(`e2e_acct_${worker}_%`);
});

test("forgot password: the link sets a new one, the old is refused, the new works", async ({ page, browser }) => {
  const email = newEmail();
  await signUpWithStore(page, email, "Forgot Store");
  const { context, page: other } = await otherDevice(browser, page);
  try {
    await other.goto("/sign-in");
    await hydrated(other);
    await other.getByRole("link", { name: "Forgot password?" }).click();
    await other.waitForURL("**/forgot-password");
    await hydrated(other);
    const before = await mailCount(email);
    await other.getByLabel("Work email").fill(email);
    await other.getByRole("button", { name: "Send reset link" }).click();
    await expect(other.getByRole("status")).toHaveText("If an account uses that email, a link is on its way.");

    const mail = await waitForMail(email, { kind: "reset", after: before });
    await other.goto(linkOf(mail));
    await hydrated(other);
    await other.getByLabel("New password").fill("a brand new password");
    await other.getByLabel("Confirm password").fill("a brand new password");
    await other.getByRole("button", { name: "Save password" }).click();
    await other.waitForURL(/\/sign-in\?.*reset=1/);
    await expect(other.getByText("Password changed. Sign in.")).toBeVisible();

    // Every session was revoked, including the one the sign-up made.
    await page.goto("/home");
    await expect(page).toHaveURL(/\/sign-in/);

    await freshAddress(other.context());
    await other.goto("/sign-in");
    await hydrated(other);
    await other.getByLabel("Work email").fill(email);
    await other.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await other.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(other.getByRole("alert").first()).toBeVisible();
    await expect(other).toHaveURL(/\/sign-in/);

    await other.getByLabel("Password", { exact: true }).fill("a brand new password");
    await other.getByRole("button", { name: "Sign in", exact: true }).click();
    await other.waitForURL("**/home");
  } finally {
    await context.close();
  }
});

test("forgot password answers the same for an address with no account, and sends nothing", async ({ page }) => {
  const ghost = newEmail();
  await page.goto("/forgot-password");
  await hydrated(page);
  await page.getByLabel("Work email").fill(ghost);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toHaveText("If an account uses that email, a link is on its way.");
  await page.waitForTimeout(1500);
  expect(await mailCount(ghost)).toBe(0);
});

test("sign-up, Account says Not confirmed, the emailed link confirms it, and the send limit shows after the first resend", async ({ page }) => {
  const email = newEmail();
  await signUpWithStore(page, email, "Confirm Store");
  await page.goto("/account");
  await hydrated(page);
  await expect(page.getByText("Not confirmed")).toBeVisible();

  const first = await waitForMail(email, { kind: "verify" });
  expect(linkOf(first)).toContain("/api/auth/verify-email");

  // Send the link again: one a minute, so the second press is refused with the wait line.
  const before = await mailCount(email);
  await page.getByRole("button", { name: "Send link" }).click();
  await expect(page.locator("p[role=status]:not([data-panel-status])")).toHaveText("Sent. Check your email.");
  await waitForMail(email, { kind: "verify", after: before });
  await page.getByRole("button", { name: "Send link" }).click();
  await expect(page.locator("p[role=status]:not([data-panel-status])")).toHaveText(/Wait a minute before asking again\./);

  await confirmByMail(page, email);
  await expect(page.getByText("Your email is confirmed. Sign in.")).toBeVisible();
  // The link does not sign anyone in; the session from sign-up is still there, and Account now says Confirmed.
  await page.goto("/account");
  await hydrated(page);
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
  await expect(page.getByText("Not confirmed")).toHaveCount(0);
});

test("an invitation sent before the account existed shows up once its email is confirmed, and not before", async ({ page, browser }) => {
  const manager = newEmail();
  await signUpWithStore(page, manager, "Invite Mail Store");
  await openPeople(page);
  const invitee = newEmail();
  const before = await mailCount(invitee);
  await invite(page, invitee, "Sales Associate");
  // The invite is emailed too (spec 4.3), with the link in it.
  const sent = await waitForMail(invitee, { kind: "invite-store", after: before });
  expect(linkOf(sent)).toContain("/invite/");
  await expect(page.getByText(`We emailed ${invitee}. You can also send them this link.`)).toBeVisible();

  const guest = await visitor(browser, page);
  try {
    await guest.context.setExtraHTTPHeaders({ "x-forwarded-for": `10.6.${worker}.${1 + Math.floor(Math.random() * 250)}` });
    await guest.page.goto("/sign-up");
    await signUp(guest.page, invitee, "Ida Invitee");
    await guest.page.waitForURL(/\/(home|welcome)/);
    // Unconfirmed: the verified-only rule keeps the invitation hidden from them.
    await expect(guest.page).toHaveURL(/\/welcome$/);
    await expect(guest.page.getByRole("heading", { name: "Invitations for you" })).toHaveCount(0);

    await confirmByMail(guest.page, invitee);
    await guest.page.goto("/welcome");
    await expect(guest.page.getByRole("heading", { name: "Invitations for you" })).toBeVisible();
    await expect(guest.page.getByText("Invite Mail Store", { exact: true })).toBeVisible();
  } finally {
    await guest.context.close();
  }
});

test("a two-step account asks for an emailed code instead, and the code signs in", async ({ page, browser }) => {
  const email = newEmail();
  await signUpWithStore(page, email, "Code Store");
  await page.goto("/account");
  await hydrated(page);
  await page.locator("#two-factor").getByRole("button", { name: "Turn on" }).click();
  await turnOnOnScreen(page, PASSWORD);
  await expect(page.locator("#two-factor").getByText(/^On\. Signing in asks for a code/)).toBeVisible();

  const { context, page: other } = await otherDevice(browser, page);
  try {
    await signInToCodePage(other, email, PASSWORD);
    const before = await mailCount(email);
    await other.getByRole("button", { name: "Email me a code instead" }).click();
    await expect(other.getByText("We emailed you a code. It works for 5 minutes.")).toBeVisible();
    const mail = await waitForMail(email, { kind: "sign-in-code", after: before });
    // No "trust this device" with an emailed code.
    await expect(other.getByLabel("Trust this device for 30 days")).toHaveCount(0);
    await other.getByLabel("Code from your email").fill(codeOf(mail));
    await other.getByRole("button", { name: "Verify", exact: true }).click();
    await other.waitForURL("**/home");
    // An emailed code never counts as the app code the admin area asks for.
    const [row] = await sql()`select s.two_factor_at from session s join "user" u on u.id = s.user_id where u.email = ${email} order by s.created_at desc limit 1`;
    expect(row.two_factor_at).toBeNull();
  } finally {
    await context.close();
  }
});

test("signing in again after confirming works", async ({ page, browser }) => {
  const email = newEmail();
  await signUpWithStore(page, email, "Again Store");
  await confirmByMail(page, email);
  const { context, page: other } = await otherDevice(browser, page);
  try {
    await signInOnScreen(other, email, PASSWORD);
  } finally {
    await context.close();
  }
});
