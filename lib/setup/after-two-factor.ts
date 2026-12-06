// Where a person goes once the two-step setup that their role required is done (0.8.9 spec §4.4): /setup when their
// active store still has a required step they can act on, else /home. One read, and only for a role that draws the map
// (the Store Manager who just made the store); the map and fixtures are the steps that read decides. Server-only.

import "server-only";

import { can } from "@/lib/access/can";
import type { NeedsTwoFactor } from "@/lib/current-member-types";
import { loadLayout } from "@/lib/layout/load";

import { setupFacts } from "./facts";

export async function homeAfterTwoFactor(person: Pick<NeedsTwoFactor, "store">): Promise<"/setup" | "/home"> {
  const { store } = person;
  if (!store || !can(store, "layout.edit")) return "/home";
  const facts = setupFacts({ layout: await loadLayout(store.id), summaries: null, productCount: null, memberCount: null, pendingInvitations: 0, isCompanyStore: false });
  return facts.hasOutline && facts.zoneCount > 0 && facts.fixtureCount > 0 ? "/home" : "/setup";
}
