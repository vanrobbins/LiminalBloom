// The facts `setupProgress` reads, put together from reads the caller already made (0.8.9 spec §4.2): `/setup` and Home both
// call it, so the two never disagree. A read the viewer's steps did not need is null, and its facts stay empty.

import type { Layout } from "@/lib/layout/types";
import { planogramList, type PlanogramSummary } from "@/lib/planograms/list";

import type { SetupFacts } from "./steps";

export type SetupInputs = {
  layout: Layout | null;
  summaries: readonly PlanogramSummary[] | null;
  productCount: number | null;
  memberCount: number | null;
  /** Invitations still open (not declined, expired or lapsed). */
  pendingInvitations: number;
  isCompanyStore: boolean;
};

export function setupFacts({ layout, summaries, productCount, memberCount, pendingInvitations, isCompanyStore }: SetupInputs): SetupFacts {
  const items = layout ? planogramList(layout, summaries ?? []).flatMap((g) => g.items) : [];
  const published = items.filter((i) => i.publishedVersion !== null);
  const first = items.find((i) => i.publishedVersion === null);
  return {
    hasOutline: layout ? layout.outline !== null : false,
    zoneCount: layout?.zones.length ?? 0,
    fixtureCount: items.length,
    productCount: productCount ?? 0,
    anyPublished: (summaries ?? []).some((s) => s.publishedVersion !== null),
    publishedCount: published.length,
    firstPublishedName: published[0]?.name ?? null,
    firstUnpublished: first ? { id: first.fixtureId, name: first.name } : null,
    memberCount: memberCount ?? 0,
    pendingInvitations,
    isCompanyStore,
  };
}
