// Helpers for invite-in-app.spec.ts: one disposable person per browser, the Account switch and the People rows.

import type { BrowserContext, Page, TestInfo } from "@playwright/test";

import { newEmail, signUpWithStore } from "./account-store";
import { newGuest, signUpPlain } from "./company-store";
import { expect, hydrated } from "./fixtures";
import { invite, openPeople } from "./invite-page";
import { confirmByMail } from "./mail-outbox";

export type Person = { context: BrowserContext; page: Page; email: string; name: string };

/** A signed-out browser; `store` gives the account a store of its own, otherwise it has none and sits on /welcome. */
export async function newPerson(browser: Parameters<typeof newGuest>[0], testInfo: TestInfo, name: string, store?: string): Promise<Person> {
  const { context, page } = await newGuest(browser, testInfo);
  // Sign-ups are limited per address, so every person comes from an address of their own.
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.7.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}` });
  const email = newEmail();
  if (store) await signUpWithStore(page, email, store);
  else await signUpPlain(page, email, name);
  // A fresh sign-up is unconfirmed, and invitations reach only confirmed addresses: follow the emailed link, as a person would.
  await confirmByMail(page, email);
  await page.goto(store ? "/home" : "/welcome");
  return { context, page, email, name };
}

/** The Store Manager sends an invitation as a Sales Associate and closes the dialog; returns the invitation's id. */
export async function inviteAs(manager: Page, email: string): Promise<string> {
  await openPeople(manager);
  const link = await invite(manager, email, "Sales Associate");
  await manager.getByRole("button", { name: "Done" }).click();
  return link.split("/invite/")[1];
}

export const inviteeRow = (manager: Page, email: string) => manager.getByRole("listitem").filter({ hasText: email });

export async function openAccount(page: Page) {
  await page.goto("/account");
  await hydrated(page);
  await expect(page.locator("#invitations").getByRole("heading", { name: "Invitations" })).toBeVisible();
}

export const invitationsSwitch = (page: Page) => page.getByRole("switch", { name: "Show invitations in my account" });
