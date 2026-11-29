// What the company-wide role screens and the store editor say when a write is
// refused or reviewed (spec 0.7.1d, 5.3). Pure strings; the store editor's own
// nesting sentence is reused, never copied.

import { nestingText, type NestingProblem } from "@/lib/access/nesting";

/** Company-wide roles per company (spec 3.3). */
export const WIDE_ROLE_CAP = 20;

export const capText = () => `A company can have ${WIDE_ROLE_CAP} company-wide roles.`;

export const nameTakenInStoreText = (store: string, role: string) => `${store} already has a role called ${role}. Rename it there first, or pick another name.`;

export const nestingInStoreText = (store: string, problem: NestingProblem, isNew = false) => `In ${store}: ${nestingText(problem, isNew)}`;

export const nestingInNewStoreText = (problem: NestingProblem, isNew = false) => `In a new store: ${nestingText(problem, isNew)}`;

/** The review dialog's extra line: every store, or the one store. Empty for a company with no store. */
export function reviewStoresLine(storeNames: readonly string[]): string {
  if (storeNames.length === 0) return "";
  return storeNames.length === 1 ? `In ${storeNames[0]}.` : `In all ${storeNames.length} stores.`;
}

/** What a store-side edit of a copy is refused with. */
export const companySetsRoleText = (company: string) => `${company} sets this role. Change it on the Company page.`;
