// The shapes Home passes from its loader to its cards (spec 0.7.0.6 section 5.1).
// Pure and client-safe: components import it. Each card has one optional field;
// the loader fills only the cards the viewer's switches allow.

import type { ListItem } from "@/lib/planograms/list";
import type { WaitingReview } from "@/lib/planograms/review";
import type { TeamTasks, YourTasks } from "@/lib/tasks/hub";
import type { MyDayHub } from "@/lib/my-day/queries";
import type { VmTimeHub } from "@/lib/schedule/coverage";
import type { SetupProgress } from "@/lib/setup/steps";

export type CardKey = "setup" | "myDay" | "yourTasks" | "teamTasks" | "vmTime" | "planograms" | "soldOut" | "invitations" | "notPlaced" | "published" | "changes" | "review" | "drafts" | "onSale" | "ai" | "stockLog";

/** A planogram on card 2. `overdue` is a due date before the store's today. */
export type PlanogramWorkRow = ListItem & { overdue: boolean };
/** `today` is the store's date the overdue flags were judged against; the card needs it for `DueBadge`. */
export type PlanogramWork = { rows: PlanogramWorkRow[]; total: number; today: string };

/** "VM time" (0.8.2, `schedule.edit`): open tasks and planograms with no VM time yet, and whether this week has a schedule day. */
export type VmTimeWork = VmTimeHub;

/** A product line on Sold out / On sale (0.8.5): name and color, linked by id. */
export type ProductLine = { id: string; name: string; color: string | null };

/** "Sold out" (0.8.5): each part is present only for a viewer who holds its switch. `list` (products.stock) is the count of sold-out carried products and the latest few; `onDisplay` (planograms.draft, 0.7.0.9) is how many still have a floor location. */
export type SoldOut = { list?: { count: number; rows: ProductLine[] }; onDisplay?: number };

/** "On sale" (0.8.5, products.sale): the count of carried products on sale and the latest few. */
export type OnSale = { count: number; rows: ProductLine[] };

/** "AI this week" (0.8.7, ai.connect): the store week's requests, the tries the daily limit stopped, and who used it most. */
export type AiWeek = { requests: number; stopped: number; top: { name: string; count: number } | null };

/** "Weekly stock log" (0.8.5, stock.report): present only when the last full week has no current log. `week` is its Monday, `YYYY-MM-DD`. */
export type StockLogDue = { week: string };

/** The parts of a card that have their own switches (0.8.5). */
export type PartKey = "soldOut.list" | "soldOut.onDisplay" | "notPlaced.products" | "notPlaced.fixtures";

/** A pending invitation on card 3 (`id` is the invite link, so null unless the viewer may act on it, as on People). `state` carries the People card's words: Expires / Expired / Lapsed. */
export type InvitationRow = { id: string | null; email: string; roleName: string; state: "pending" | "expired" | "lapsed" | "declined"; expiresAt: Date };

/** Card 4: counts of what has no place or no planogram yet. */
export type NotPlaced = { products?: number; fixtures?: number };

/** A publish on card 5. */
export type PublishRow = { fixtureId: string; fixtureName: string; version: number; publisherName: string; publishedAt: Date };

/** An access event on card 6, already worded by `activityText`. */
export type ChangeRow = { id: string; text: string; at: Date };

/** "Waiting for review" (publishers): the oldest few, the whole count, and the now the ages are judged against. */
export type ReviewWork = { rows: WaitingReview[]; total: number; now: Date };

/** A row of "Your drafts": the viewer's own round, `status` already worded. */
export type DraftRow = { id: string; fixtureId: string; fixtureName: string; kind: "planogram" | "adjustment"; status: string };

export type HomeData = {
  /** "Set up the store" (0.8.9): the viewer's steps and counts, from lib/setup. */
  setup?: SetupProgress;
  /** My Day (0.8.3): set by `HomeCards` from the page-level `myDayHub` read, not by `loadHome`. */
  myDay?: MyDayHub;
  /** Tasks (0.8.1): the viewer's own open tasks, and (tasks.manage) the team's. */
  yourTasks?: YourTasks;
  teamTasks?: TeamTasks;
  vmTime?: VmTimeWork;
  planograms?: PlanogramWork;
  soldOut?: SoldOut;
  onSale?: OnSale;
  ai?: AiWeek;
  stockLog?: StockLogDue;
  invitations?: InvitationRow[];
  notPlaced?: NotPlaced;
  published?: PublishRow[];
  changes?: ChangeRow[];
  review?: ReviewWork;
  drafts?: DraftRow[];
};
