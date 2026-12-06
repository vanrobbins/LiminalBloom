// Helpers for the terms, Delete account and Download my data specs (0.8.10.5): a sign-up with no store, a way to set (or clear) the terms
// version straight in the development database, a task naming a person, and the cleaning of the audit rows a delete leaves. Written as the
// table owner, like the rest of the e2e setup. platform_events is insert-only by design, so `clearAccountDeleted` switches its trigger off
// for the one kind of row these specs make (an HMAC label of the e2e address, which only this file can compute).

import { createHmac, randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";

import { PASSWORD } from "./account-store";
import { hydrated } from "./fixtures";
import { sql } from "./map-store";
import { agreeToTerms } from "./sign-up-form";
import { freshAddress } from "./two-factor-screens";

/** The sign-up screen, filled and ticked, with no store made afterwards. Waits for the page it lands on. */
export async function signUpOnly(page: Page, email: string, name = "Acct Tester") {
  await freshAddress(page.context());
  await page.goto("/sign-up");
  await hydrated(page);
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await agreeToTerms(page);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/(home|welcome)/);
}

export async function termsOf(email: string): Promise<{ version: string | null; at: Date | null }> {
  const [row] = await sql()`select terms_version, terms_accepted_at from "user" where email = ${email}`;
  return { version: (row?.terms_version as string | null) ?? null, at: row?.terms_accepted_at ? new Date(row.terms_accepted_at as string) : null };
}

/** Pretends the person agreed to another version (or none): they will be asked at their next page. */
export async function setTermsVersion(email: string, version: string | null): Promise<void> {
  await sql()`update "user" set terms_version = ${version} where email = ${email}`;
}

export async function userExists(email: string): Promise<boolean> {
  return (await sql()`select 1 from "user" where email = ${email}`).length === 1;
}

/** Puts the account in the store as a person with the named built-in role. */
export async function joinStore(email: string, storeName: string, roleName: string): Promise<void> {
  await sql()`insert into member (id, organization_id, user_id, role, created_at, role_id)
    select ${randomUUID()}, o.id, u.id, 'member', now(), (select id from role_definitions where store_id = o.id and name = ${roleName})
    from organization o, "user" u where o.name = ${storeName} and u.email = ${email}`;
}

/** A task in the store assigned to the account, naming them, made by someone else's name. Returns its title. */
export async function addTaskFor(email: string, storeName: string, name: string): Promise<string> {
  const title = `E2E Task for ${name} ${randomUUID().slice(0, 5)}`;
  await sql()`insert into tasks (store_id, title, assigned_to, assigned_to_name, created_by_name)
    select o.id, ${title}, u.id, ${name}, 'Store Boss' from organization o, "user" u where o.name = ${storeName} and u.email = ${email}`;
  return title;
}

/** The label the audit row keeps for an address (the server's HMAC, lib/account/delete.ts). */
export const auditLabel = (email: string) => createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(email.trim().toLowerCase()).digest("hex");

export async function accountDeletedRows(email: string) {
  return sql()`select actor_id, actor_name, target_kind, target_label, reason from platform_events where action = 'account_deleted' and target_label = ${auditLabel(email)}`;
}

/** Removes the audit rows of the given addresses. */
export async function clearAccountDeleted(emails: string[]): Promise<void> {
  if (emails.length === 0) return;
  const db = sql();
  await db.transaction([
    db`alter table platform_events disable trigger user`,
    db`delete from platform_events where action = 'account_deleted' and target_label = any(${emails.map(auditLabel)})`,
    db`alter table platform_events enable trigger user`,
  ]);
}
