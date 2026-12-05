// Quick Adjust (0.7.0.9 spec §5.1): replace a sold-out or on-sale tile of the published planogram with something in stock,
// or leave it empty, then compare and publish. For those who may draft; with no published version there is nothing to adjust.
// ?product=<id> selects that product's first tile and opens its panel.

import { ClipboardList } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { QuickAdjustScreen } from "@/components/quick-adjust/quick-adjust-screen";
import { screenKey } from "@/components/quick-adjust/screen-key";
import { LocalTime } from "@/components/time/local-time";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { InfoPopover } from "@/components/ui/info-popover";
import { can } from "@/lib/access/can";
import { requireSwitch } from "@/lib/current-member";
import { loadLayout } from "@/lib/layout/load";
import { planogramOwner, planogramScope } from "@/lib/planograms/faces";
import { productLooks } from "@/lib/planograms/product-looks";
import { loadPlanogram } from "@/lib/planograms/queries";
import { reviewHistory } from "@/lib/planograms/review";
import { shownRound } from "@/lib/planograms/review-words";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ fixtureId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdjustPage({ params, searchParams }: Params) {
  const member = await requireSwitch("planograms.draft");
  const { activeStoreId } = member;
  const { fixtureId } = await params;
  const query = await searchParams;
  if (!z.uuid().safeParse(fixtureId).success) notFound();

  const layout = await loadLayout(activeStoreId);
  const owner = planogramOwner(layout, fixtureId);
  if (!owner) notFound();
  if (owner.id !== fixtureId) {
    const rest = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    redirect(`/planograms/${owner.id}/adjust${rest.size ? `?${rest}` : ""}`);
  }
  const scope = planogramScope(layout, owner.id);
  if (!scope || scope.faces.length === 0) notFound();

  const state = await loadPlanogram(activeStoreId, owner.id, true);
  // Nothing published, nothing to adjust.
  if (!state.row || !state.latest || state.row.publishedVersion === null) notFound();
  const { draft, published } = state.adjustments;
  const replacements = [draft, published].flatMap((adjustment) => (adjustment?.changes ?? []).flatMap((c) => (c.kind === "replace" ? [c.replacement.productId] : [])));
  const looks = await productLooks(activeStoreId, [...state.latest.placements.map((p) => p.productId), ...replacements]);
  // The round over this draft: waiting for review, or the last one sent back.
  const rounds = draft ? await reviewHistory(activeStoreId, state.row.id, draft.id) : [];
  const product = typeof query.product === "string" && z.uuid().safeParse(query.product).success ? query.product : null;

  // 0.8.1: Add task (tasks.manage) links the open draft, else the published Quick Adjust; the published one's floor mark reads as a quiet line.
  const taskAdjustmentId = draft?.id ?? published?.id ?? null;
  const addTask = can(member, "tasks.manage") ? `/tasks/new?fixture=${owner.id}${taskAdjustmentId ? `&adjustment=${taskAdjustmentId}` : ""}` : null;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <PageHeader
        title={scope.fixtureName}
        back={{ href: `/planograms/${owner.id}`, label: "Planogram" }}
        note={
          published?.floorSetAt && published.floorSetByName ? (
            <span data-floor-set className="flex flex-wrap items-center gap-x-1">
              <span>
                Set on the floor <LocalTime at={published.floorSetAt} /> · {published.floorSetByName}
              </span>
              <InfoPopover term="setOnFloor" />
            </span>
          ) : undefined
        }
        actions={
          addTask ? (
            <Button asChild icon variant="secondary">
              <Link href={addTask} aria-label="Add task">
                <ClipboardList aria-hidden="true" strokeWidth={1.75} className="size-5" />
              </Link>
            </Button>
          ) : null
        }
      />
      <QuickAdjustScreen
        // A new version or published adjustment starts over from what the page reads. A draft opened here is not a new screen (it
        // keeps the choice in hand through the refresh); one opened or ended elsewhere is taken by useAdjustment.
        key={screenKey(state.latest.number, published?.id ?? null)}
        scope={scope}
        version={state.latest}
        draft={draft}
        published={published}
        looks={looks}
        productId={product}
        member={member}
        review={shownRound(rounds, true)}
        now={new Date().toISOString()}
        viewerId={member.user.id}
        hasReviews={rounds.length > 0}
      />
    </div>
  );
}
