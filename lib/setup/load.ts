// What `/setup` and the Hub card show for one viewer (0.8.9 spec §4). Facts come from the same reads Home uses; only the reads
// this viewer's steps need run, together. Server-only.

import "server-only";

import { invitationRowsFor, memberCount } from "@/lib/access/people";
import { aiEnabled } from "@/lib/ai/enabled";
import { aiStatusFor } from "@/lib/ai/status";
import { isCompanyStore } from "@/lib/catalog/definitions-locked";
import type { Member } from "@/lib/current-member";
import { homeReads } from "@/lib/home/queries";
import { loadLayout } from "@/lib/layout/load";
import { planogramList } from "@/lib/planograms/list";
import { planogramSummaries } from "@/lib/planograms/queries";

import { readSkips } from "./skips";
import { setupProgress, setupReads, type SetupAi, type SetupFacts, type SetupProgress } from "./steps";

export async function loadSetup(member: Member, now: Date = new Date()): Promise<SetupProgress> {
  const storeId = member.activeStoreId;
  const aiOn = aiEnabled();
  const reads = setupReads(member, aiOn);
  const [layout, summaries, home, invitations, members, status, skips] = await Promise.all([
    reads.layout ? loadLayout(storeId) : null,
    reads.summaries ? planogramSummaries(storeId) : null,
    reads.products ? homeReads(storeId) : null,
    reads.team ? invitationRowsFor(member, now) : null,
    reads.team ? memberCount(storeId) : null,
    reads.ai ? aiStatusFor(member, now) : null,
    readSkips(storeId),
  ]);
  const items = layout ? planogramList(layout, summaries ?? []).flatMap((g) => g.items) : [];
  const published = items.filter((i) => i.publishedVersion !== null);
  const first = items.find((i) => i.publishedVersion === null);
  const facts: SetupFacts = {
    hasOutline: layout ? layout.outline !== null : false,
    zoneCount: layout?.zones.length ?? 0,
    fixtureCount: items.length,
    productCount: home?.productCount ?? 0,
    anyPublished: (summaries ?? []).some((s) => s.publishedVersion !== null),
    publishedCount: published.length,
    firstPublishedName: published[0]?.name ?? null,
    firstUnpublished: first ? { id: first.fixtureId, name: first.name } : null,
    memberCount: members ?? 0,
    pendingInvitations: invitations?.filter((i) => !i.declined && !i.expired && !i.lapsed).length ?? 0,
    isCompanyStore: isCompanyStore(member),
  };
  const ai: SetupAi = status && status.state !== "off" ? { state: status.state, model: status.model } : null;
  return setupProgress(facts, member, skips, ai);
}
