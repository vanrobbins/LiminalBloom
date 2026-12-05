// The e2e mailbox (0.8.4 spec 3.1): with E2E=1 every mail the app sends is a `verification` row whose
// identifier is `e2e-mail:<address>` and whose value is JSON { subject, text, url, kind }. These helpers read
// the newest one for an address and pull out the link or the six-digit code, as a person reading their inbox would.

import type { Page } from "@playwright/test";

import { sql } from "./map-store";

export type OutboxMail = { subject: string; text: string; url: string | null; kind: string; createdAt: Date };

const identifier = (address: string) => `e2e-mail:${address.toLowerCase()}`;

function parse(row: { value: string; created_at: string | Date }): OutboxMail {
  const body = JSON.parse(row.value) as { subject: string; text: string; url: string | null; kind: string };
  return { ...body, createdAt: new Date(row.created_at) };
}

/** Every mail sent to the address so far, newest first. */
export async function mailsFor(address: string): Promise<OutboxMail[]> {
  const rows = await sql()`select value, created_at from verification where identifier = ${identifier(address)} order by created_at desc, id desc`;
  return rows.map((row) => parse(row as { value: string; created_at: string }));
}

/** How many mails the address has had: take it before an action, then wait for one more. */
export async function mailCount(address: string): Promise<number> {
  const [row] = await sql()`select count(*)::int as n from verification where identifier = ${identifier(address)}`;
  return Number(row.n);
}

/** The newest mail for the address once it has more than `after` (mail goes after the response, so poll). Optionally of one kind. */
export async function waitForMail(address: string, options: { after?: number; kind?: string; timeoutMs?: number } = {}): Promise<OutboxMail> {
  const { after = 0, kind, timeoutMs = 15_000 } = options;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const all = await mailsFor(address);
    const mail = kind ? all.find((m) => m.kind === kind) : all[0];
    if (all.length > after && mail) return mail;
    if (Date.now() > deadline) throw new Error(`No ${kind ?? ""} mail for ${address} after ${after} (have ${all.length}).`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** The link in a mail. */
export function linkOf(mail: OutboxMail): string {
  if (!mail.url) throw new Error(`Mail "${mail.subject}" has no link.`);
  return mail.url;
}

/** The six-digit sign-in code in a mail's text. */
export function codeOf(mail: OutboxMail): string {
  const match = /code is (\d{6})/.exec(mail.text);
  if (!match) throw new Error(`Mail "${mail.subject}" has no code.`);
  return match[1];
}

/** Follows the newest confirmation link for an address, as a person would from their inbox. Resolves on the sign-in page with the notice. */
export async function confirmByMail(page: Page, address: string, after = 0): Promise<void> {
  const mail = await waitForMail(address, { kind: "verify", after });
  await page.goto(linkOf(mail));
  await page.waitForURL(/\/sign-in/);
}

/** Removes the outbox rows for disposable addresses (LIKE pattern, e.g. `e2e_acct_0_%`). */
export async function clearMail(pattern: string): Promise<void> {
  await sql()`delete from verification where identifier like ${`e2e-mail:${pattern}`}`;
}
