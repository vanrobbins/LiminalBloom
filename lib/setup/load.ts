// What `/setup` shows for one viewer (0.8.9 spec §4). The facts come from the same reads Home uses; only the reads this
// viewer's steps need run, together. Home builds the same facts from its own reads (`setupFacts`). Server-only.

import "server-only";

import { invitationRowsFor, memberCount } from "@/lib/access/people";
import { aiEnabled } from "@/lib/ai/enabled";
import { aiStatusFor } from "@/lib/ai/status";
import { isCompanyStore } from "@/lib/catalog/definitions-locked";
import type { Member } from "@/lib/current-member";
import { homeReads } from "@/lib/home/queries";
import { loadLayout } from "@/lib/layout/load";
import { planogramSummaries } from "@/lib/planograms/queries";

import { setupFacts } from "./facts";
import { readSkips } from "./skips";
import { aiOf, setupProgress, setupReads, type SetupProgress } from "./steps";

export async function loadSetup(member: Member, now: Date = new Date()): Promise<SetupProgress> {
  const storeId = member.activeStoreId;
  const reads = setupReads(member, aiEnabled());
  const [layout, summaries, home, invitations, members, status, skips] = await Promise.all([
    reads.layout ? loadLayout(storeId) : null,
    reads.summaries ? planogramSummaries(storeId) : null,
    reads.products ? homeReads(storeId) : null,
    reads.team ? invitationRowsFor(member, now) : null,
    reads.team ? memberCount(storeId, member.user.id) : null,
    reads.ai ? aiStatusFor(member, now) : null,
    reads.skips ? readSkips(storeId) : [],
  ]);
  const facts = setupFacts({
    layout,
    summaries,
    productCount: home?.productCount ?? null,
    memberCount: members,
    pendingInvitations: invitations?.filter((i) => !i.declined && !i.expired && !i.lapsed).length ?? 0,
    isCompanyStore: isCompanyStore(member),
  });
  return setupProgress(facts, member, skips, aiOf(status));
}
