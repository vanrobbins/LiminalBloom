// Home's cards (0.7.0.6 spec sections 4 and 6): an async Server Component, so it can sit
// inside one Suspense. It loads what this viewer may see, then renders the cards that have
// something to say, in order, in a grid (one column on a phone, two from a tablet; a wide card
// adds `md:col-span-2` itself). If none do, one calm line.
//
// Each card is one `case` in `Card`. A card component takes its slice of `data` and renders its
// own `HomeCard`; it never re-checks the viewer's switches (`shownCards` already did).

import { can } from "@/lib/access/can";
import { requireMember } from "@/lib/current-member";
import { shownCards } from "@/lib/home/cards";
import { loadHome } from "@/lib/home/load";
import { invitationsForMe } from "@/lib/invitations/for-me";
import type { CardKey, HomeData } from "@/lib/home/types";
import type { MyDayHub } from "@/lib/my-day/queries";

import { AiWeekCard } from "./ai-week-card";
import { ForMeCard } from "./for-me-card";
import { MyDayCard } from "./my-day-card";
import { NotPlacedCard } from "./not-placed-card";
import { OnSaleCard } from "./on-sale-card";
import { PlanogramWorkCard } from "./planogram-work-card";
import { RecentChangesCard } from "./recent-changes-card";
import { RecentPublishesCard } from "./recent-publishes-card";
import { ReviewCard } from "./review-card";
import { SetupCard } from "./setup-card";
import { SoldOutCard } from "./sold-out-card";
import { StockLogCard } from "./stock-log-card";
import { TeamTasksCard } from "./team-tasks-card";
import { VmTimeCard } from "./vm-time-card";
import { WaitingInvitationsCard } from "./waiting-invitations-card";
import { YourDraftsCard } from "./your-drafts-card";
import { YourTasksCard } from "./your-tasks-card";

function Card({ cardKey, data, canDraft, canTask }: { cardKey: CardKey; data: HomeData; canDraft: boolean; canTask: boolean }) {
  switch (cardKey) {
    case "setup":
      return data.setup ? <SetupCard setup={data.setup} /> : null;
    case "myDay":
      return data.myDay ? <MyDayCard hub={data.myDay} /> : null;
    case "yourTasks":
      return data.yourTasks ? <YourTasksCard work={data.yourTasks} /> : null;
    case "teamTasks":
      return data.teamTasks ? <TeamTasksCard work={data.teamTasks} /> : null;
    case "vmTime":
      return data.vmTime ? <VmTimeCard work={data.vmTime} canTask={canTask} /> : null;
    case "invitations":
      return data.invitations ? <WaitingInvitationsCard rows={data.invitations} /> : null;
    case "changes":
      return data.changes ? <RecentChangesCard rows={data.changes} /> : null;
    case "planograms":
      return data.planograms ? <PlanogramWorkCard work={data.planograms} canDraft={canDraft} /> : null;
    case "soldOut":
      return data.soldOut ? <SoldOutCard soldOut={data.soldOut} /> : null;
    case "notPlaced":
      return data.notPlaced ? <NotPlacedCard notPlaced={data.notPlaced} /> : null;
    case "review":
      return data.review ? <ReviewCard work={data.review} /> : null;
    case "drafts":
      return data.drafts ? <YourDraftsCard rows={data.drafts} /> : null;
    case "published":
      return data.published ? <RecentPublishesCard rows={data.published} /> : null;
    case "onSale":
      return data.onSale ? <OnSaleCard onSale={data.onSale} /> : null;
    case "ai":
      return data.ai ? <AiWeekCard week={data.ai} /> : null;
    case "stockLog":
      return data.stockLog ? <StockLogCard stockLog={data.stockLog} /> : null;
  }
}

/** `myDay` is the page's own read (before the Suspense); `lifted` means VM view already drew the card above the search. */
export async function HomeCards({ myDay, lifted = false }: { myDay: MyDayHub; lifted?: boolean }) {
  const member = await requireMember();
  // "Invitations for you" is about the person, not the store: read beside the store's cards, shown first.
  const [data, forMe] = await Promise.all([loadHome(member), invitationsForMe({ id: member.user.id, email: member.user.email })]);
  const shown = shownCards(member, { ...data, myDay }).filter((key) => !(lifted && key === "myDay"));

  if (shown.length === 0 && forMe.length === 0) return <p className="text-ink-muted">Nothing needs you right now.</p>;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {forMe.length > 0 ? <ForMeCard rows={forMe} /> : null}
      {shown.map((key) => (
        <Card key={key} cardKey={key} data={{ ...data, myDay }} canDraft={can(member, "planograms.draft")} canTask={can(member, "tasks.manage")} />
      ))}
    </div>
  );
}
