// Is this person unable to edit the definitions of the store they work in? In a company store the products and
// categories are the company's: only a company.catalog holder of that company edits them (0.7.3 spec §3, §4.1).
// Pure, from what the session already holds, so the shell, Home and the palette can hide entry points that could
// only be refused. Hiding is a courtesy: every action and page still checks on the server (catalogEditableFromStore).

import type { Member } from "@/lib/current-member-types";

export function definitionsLocked(member: Pick<Member, "stores" | "activeStoreId" | "company">): boolean {
  const store = member.stores.find((s) => s.id === member.activeStoreId);
  if (!store || store.companyId === null) return false;
  const company = member.company;
  return !(company !== null && company.id === store.companyId && company.switches.includes("company.catalog"));
}

/** The active store is a company store (it reads its company's catalog). */
export function isCompanyStore(member: Pick<Member, "stores" | "activeStoreId">): boolean {
  return member.stores.find((s) => s.id === member.activeStoreId)?.companyId != null;
}
