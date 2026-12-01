// Planograms (spec §5.1): one per fixture, grouped by zone.

import { PlanogramList } from "@/components/planograms/planogram-list";
import { ReviewQueue } from "@/components/planograms/review-queue";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { can } from "@/lib/access/can";
import { requireMember } from "@/lib/current-member";
import { loadLayout } from "@/lib/layout/load";
import { planogramList } from "@/lib/planograms/list";
import { planogramSummaries } from "@/lib/planograms/queries";
import { waitingReviews } from "@/lib/planograms/review";
import { storeTimezone } from "@/lib/store-settings";
import { storeToday } from "@/lib/time/format";
import { InfoPopover } from "@/components/ui/info-popover";

export const dynamic = "force-dynamic";

export default async function PlanogramsPage() {
  const member = await requireMember();
  const { activeStoreId } = member;
  const [layout, summaries, zone, waiting] = await Promise.all([loadLayout(activeStoreId), planogramSummaries(activeStoreId, can(member, "planograms.draft") || can(member, "planograms.publish")), storeTimezone(activeStoreId), can(member, "planograms.publish") ? waitingReviews(activeStoreId) : []]);
  const now = new Date();
  const today = storeToday(zone);
  const groups = planogramList(layout, summaries, now);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title="Planograms" actions={<InfoPopover term="planogram" />} />
      <ReviewQueue rows={waiting} now={now} />
      {groups.length === 0 ? (
        <Card className="flex flex-col items-start gap-3">
          <p className="text-ink">No fixtures that show product yet.</p>
          <p className="text-sm text-ink-muted">Add tables, racks or wall bays to the store layout, and each gets a planogram.</p>
          {can(member, "layout.edit") ? (
            <Button asChild>
              <a href="/layout/edit">Edit the store layout</a>
            </Button>
          ) : null}
        </Card>
      ) : (
        <PlanogramList groups={groups} today={today} storeKey={activeStoreId} />
      )}
    </div>
  );
}
