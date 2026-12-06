// Planogram Detail (spec §5.2): the published planogram, the draft, or a past
// version (?version=K), face by face; ?product=<id> highlights a product.

import { History, Zap } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { AdjustmentLines } from "@/components/planograms/adjusted-line";
import { OpenTaskLines } from "@/components/planograms/open-task-lines";
import { PlanogramScreen } from "@/components/planograms/planogram-screen";
import { PrintLink, PrintViewProvider } from "@/components/planograms/print-link";
import { ShareSheet } from "@/components/planograms/share-sheet";
import { SwitchStoreCard } from "@/components/planograms/switch-store-card";
import { PageHeader } from "@/components/shell/page-header";
import { SetupReturn } from "@/components/setup/setup-return";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/access/can";
import { aiStatusFor } from "@/lib/ai/status";
import { requireMember } from "@/lib/current-member";
import { loadLayout } from "@/lib/layout/load";
import { adjustedFloor, replacedSpots } from "@/lib/planograms/adjust";
import { planogramOwner, planogramScope } from "@/lib/planograms/faces";
import { productLooks } from "@/lib/planograms/product-looks";
import { loadPlanogram, loadVersion } from "@/lib/planograms/queries";
import { reviewHistory } from "@/lib/planograms/review";
import { shownRound } from "@/lib/planograms/review-words";
import { switchTarget } from "@/lib/planograms/store-switch";
import { storeTimezone } from "@/lib/store-settings";
import { openTasksFor } from "@/lib/tasks/queries";
import { storeToday } from "@/lib/time/format";

export const dynamic = "force-dynamic";
// Auto-Build runs as a Server Action of this page: one AI request can take most of a minute (callAi stops it at 60 s).
export const maxDuration = 90;

type Params = { params: Promise<{ fixtureId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PlanogramPage({ params, searchParams }: Params) {
  const member = await requireMember();
  const { activeStoreId } = member;
  const { fixtureId } = await params;
  const query = await searchParams;
  if (!z.uuid().safeParse(fixtureId).success) notFound();

  const layout = await loadLayout(activeStoreId);
  const owner = planogramOwner(layout, fixtureId);
  if (!owner) {
    // A member link from another of the person's stores (?store=): offer the switch, never switch on GET (spec �4.2).
    const other = switchTarget(member.stores, activeStoreId, query.store);
    if (other && (await loadLayout(other.id)).fixtures.some((f) => f.id === fixtureId)) {
      return (
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          <PageHeader title="Planogram" back={{ href: "/planograms", label: "Planograms" }} />
          <SwitchStoreCard activeStoreId={activeStoreId} store={other} />
        </div>
      );
    }
    notFound();
  }
  if (owner.id !== fixtureId) {
    const rest = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    redirect(`/planograms/${owner.id}${rest.size ? `?${rest}` : ""}`);
  }
  const scope = planogramScope(layout, owner.id);
  if (!scope || scope.faces.length === 0) notFound();

  const [state, zone] = await Promise.all([loadPlanogram(activeStoreId, owner.id, true), storeTimezone(activeStoreId)]);
  const today = storeToday(zone);
  // Open tasks for this planogram (0.8.1): everyone with view sees them, as they see /tasks.
  const openTasks = state.row ? await openTasksFor(activeStoreId, state.row.id, today) : [];
  const versionNumber = z.coerce.number().int().min(1).safeParse(query.version);
  const viewing = versionNumber.success && state.row ? await loadVersion(activeStoreId, state.row.id, versionNumber.data) : null;
  // The Published view draws the version with its published Quick Adjust applied (0.7.0.9 spec §6.4); the monthly draft and past versions are plain.
  const adjusted = state.latest && state.adjustments.published ? { ...state.latest, placements: adjustedFloor(state.latest, state.adjustments.published.changes) } : state.latest;
  const looks = await productLooks(activeStoreId, [...(state.latest?.placements ?? []), ...(adjusted?.placements ?? []), ...(viewing?.placements ?? [])].map((p) => p.productId));
  // A Quick Adjust draft goes to the client only for those who may draft or publish it (the line hides it from the rest too).
  const sees = can(member, "planograms.draft") || can(member, "planograms.publish");
  // The round over the draft: waiting for review, or the last one sent back (those who may draft or publish only).
  const rounds = sees && state.row ? await reviewHistory(activeStoreId, state.row.id, null) : [];
  const review = shownRound(rounds, state.draft !== null);
  // Auto-Build's button reads this (0.8.8); only those who may draft see the feature.
  const aiStatus = can(member, "planograms.draft") ? await aiStatusFor(member) : null;
  const product = typeof query.product === "string" && z.uuid().safeParse(query.product).success ? query.product : null;

  return (
    <PrintViewProvider>
      {/* Wider while the desktop products panel shows (library-panel.tsx marks itself data-library). */}
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 has-[[data-library]]:max-w-7xl">
        <PageHeader
          title={scope.fixtureName}
          back={{ href: "/planograms", label: "Planograms" }}
          actionsBelow
          actions={
            state.row?.publishedVersion ? (
              <>
                <ShareSheet fixtureId={owner.id} planogramId={state.row.id} storeId={activeStoreId} fixtureName={scope.fixtureName} canPublish={can(member, "planograms.publish")} />
                {/* Print follows the view on screen: the draft, a past version, or the floor (print-link.tsx). */}
                <PrintLink fixtureId={owner.id} pastVersion={viewing?.number} />
                {can(member, "planograms.draft") ? (
                  <Button asChild variant="secondary" icon>
                    <Link href={`/planograms/${owner.id}/adjust`} aria-label="Quick Adjust">
                      <Zap aria-hidden="true" strokeWidth={1.75} className="size-5" />
                    </Link>
                  </Button>
                ) : null}
                <Button asChild variant="secondary" icon>
                  <Link href={`/planograms/${owner.id}/history`} aria-label="History">
                    <History aria-hidden="true" strokeWidth={1.75} className="size-5" />
                  </Link>
                </Button>
              </>
            ) : null
          }
        />
        <SetupReturn flag={query.setup} />
        <PlanogramScreen
          key={`${state.row?.version ?? 0}-${viewing?.number ?? 0}`}
          scope={scope}
          row={state.row}
          latest={adjusted}
          plain={state.latest}
          draft={state.draft}
          viewing={viewing}
          looks={looks}
          highlightProductId={product}
          dueDate={state.row?.dueDate ?? null}
          today={today}
          replacedSpots={replacedSpots(state.adjustments.published?.changes ?? [])}
          afterStatus={
            viewing ? undefined : (
              <>
                {state.latest ? <AdjustmentLines fixtureId={owner.id} scope={scope} adjustments={sees ? state.adjustments : { ...state.adjustments, draft: null }} version={state.latest} looks={looks} member={member} /> : null}
                <OpenTaskLines tasks={openTasks} fixtureId={owner.id} today={today} />
              </>
            )
          }
          member={member}
          storeId={activeStoreId}
          userId={member.user.id}
          latestRound={rounds[0] ? { id: rounds[0].id, state: rounds[0].state, at: rounds[0].createdAt.getTime() } : null}
          review={review}
          now={new Date().toISOString()}
          hasReviews={rounds.length > 0}
          aiStatus={aiStatus}
        />
      </div>
    </PrintViewProvider>
  );
}
