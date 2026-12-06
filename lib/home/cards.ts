// Which Home cards a viewer may see and which reads the loader must run for
// them (spec 0.7.0.6 sections 4 and 5.4). Pure, no server imports. Gating tests
// switches, never role names. A hidden card leaves no gap, and a viewer without
// a switch is never sent the data (the loader asks `readsFor` first).

import { can, type Holder } from "@/lib/access/can";
import type { Switch } from "@/lib/access/switches";

import type { CardKey, HomeData, PartKey } from "./types";

/** One order for every role, in four bands (0.8.5 spec §4.3). A card keeps its place whatever it holds; "ai" (0.8.7) follows "onSale".
 */
export const CARD_ORDER: readonly CardKey[] = [
  // Start here
  "setup", "myDay",
  // Yours
  "yourTasks", "drafts",
  // The team's work that needs someone
  "teamTasks", "review", "planograms", "vmTime", "soldOut", "stockLog",
  // Keep an eye on
  "invitations", "notPlaced", "onSale", "ai", "published", "changes",
];

/** Every switch names the Hub cards it brings; a new switch fails to compile until it is listed here. */
export const HUB_BY_SWITCH: Record<Switch, readonly CardKey[]> = {
  view: ["myDay", "yourTasks", "published"],
  "products.stock": ["soldOut"],
  "products.sale": ["onSale"],
  "planograms.draft": ["planograms", "soldOut", "drafts", "notPlaced", "setup"],
  "planograms.publish": ["planograms", "review"],
  "layout.edit": ["setup"],
  "products.edit": ["setup", "notPlaced"],
  "people.manage": ["setup", "invitations"],
  "roles.manage": ["changes"],
  // No card: name and time zone change once; the Store page holds them.
  "store.settings": [],
  "stock.report": ["stockLog"],
  "tasks.manage": ["teamTasks"],
  "schedule.edit": ["vmTime"],
  "ai.connect": ["ai"],
};

/** Each card is allowed when the viewer holds any of these: derived from HUB_BY_SWITCH, never kept by hand. */
const CARD_SWITCHES: Record<CardKey, readonly Switch[]> = (() => {
  const map = Object.fromEntries(CARD_ORDER.map((k) => [k, [] as Switch[]])) as Record<CardKey, Switch[]>;
  for (const [s, keys] of Object.entries(HUB_BY_SWITCH) as [Switch, readonly CardKey[]][]) for (const k of keys) map[k].push(s);
  return map;
})();

/** A card part is read and sent only to a viewer who holds one of its switches. */
const PART_SWITCHES: Record<PartKey, readonly Switch[]> = {
  "soldOut.list": ["products.stock"],
  "soldOut.onDisplay": ["planograms.draft"],
  "notPlaced.products": ["products.edit", "planograms.draft"],
  "notPlaced.fixtures": ["planograms.draft"],
};

/** The cards a role holding these switches can see, in order (for the roles editor); data-driven cards are included. */
export function hubCardsFor(switches: Iterable<Switch>): CardKey[] {
  const held = new Set(switches);
  return CARD_ORDER.filter((k) => CARD_SWITCHES[k].some((s) => held.has(s)));
}

const holdsAny = (holder: Holder, switches: readonly Switch[]) => switches.some((s) => can(holder, s));

export function cardAllowed(holder: Holder, key: CardKey): boolean {
  return holdsAny(holder, CARD_SWITCHES[key]);
}

export function partAllowed(holder: Holder, part: PartKey): boolean {
  return holdsAny(holder, PART_SWITCHES[part]);
}

export type Reads = { tasks: boolean; teamTasks: boolean; vmTime: boolean; planograms: boolean; summaries: boolean; invitations: boolean; activity: boolean; soldOut: boolean; soldOutList: boolean; onSale: boolean; ai: boolean; stockLog: boolean; review: boolean; drafts: boolean; batch: boolean };

/** Which reads `loadHome` starts for this viewer. */
export function readsFor(holder: Holder): Reads {
  return {
    // Everyone sees their own tasks; the team's are for those who manage tasks (0.8.1).
    tasks: true,
    teamTasks: can(holder, "tasks.manage"),
    // "VM time" (0.8.2): the not-scheduled read, and the card, for those who edit the schedule.
    vmTime: can(holder, "schedule.edit"),
    // Planogram work and the not-placed fixtures count; layout.edit also needs the layout for the setup step.
    planograms: holdsAny(holder, ["planograms.draft", "planograms.publish", "layout.edit"]),
    // The summaries (due dates, drafts) feed only cards 2 and 4; layout.edit alone needs just the layout.
    summaries: holdsAny(holder, ["planograms.draft", "planograms.publish"]),
    invitations: can(holder, "people.manage"),
    activity: can(holder, "roles.manage"),
    // One count inside the home batch, run only for those who may open the adjust page.
    soldOut: partAllowed(holder, "soldOut.onDisplay"),
    // Sold out's list part (products.stock), On sale (products.sale) and the missing stock log (stock.report): each read only with its own switch (0.8.5).
    soldOutList: partAllowed(holder, "soldOut.list"),
    onSale: can(holder, "products.sale"),
    // "AI this week" (0.8.7): the week's usage, for those who connect AI.
    ai: can(holder, "ai.connect"),
    stockLog: can(holder, "stock.report"),
    // The review queue for publishers; the viewer's own sent drafts for drafters.
    review: can(holder, "planograms.publish"),
    drafts: can(holder, "planograms.draft"),
    batch: true,
  };
}

function hasContent(key: CardKey, data: HomeData): boolean {
  switch (key) {
    case "setup":
      // Hides once every required step is done or skipped; the optional AI step never keeps it (0.8.9).
      return (data.setup?.remaining ?? 0) > 0;
    case "myDay":
      // Only a viewer with a block today (window "none" hides it).
      return data.myDay !== undefined && data.myDay.window !== "none";
    case "yourTasks":
      return (data.yourTasks?.rows.length ?? 0) > 0;
    case "teamTasks":
      return (data.teamTasks?.rows.length ?? 0) > 0;
    case "vmTime":
      // Hides when nothing is unscheduled and this week has a day; with no day it always says so.
      return data.vmTime !== undefined && (data.vmTime.total > 0 || !data.vmTime.weekHasDays);
    case "planograms":
      return (data.planograms?.rows.length ?? 0) > 0;
    case "review":
      return (data.review?.rows.length ?? 0) > 0;
    case "drafts":
      return (data.drafts?.length ?? 0) > 0;
    case "soldOut":
      return (data.soldOut?.list?.count ?? 0) > 0 || (data.soldOut?.onDisplay ?? 0) > 0;
    case "onSale":
      return (data.onSale?.count ?? 0) > 0;
    case "ai":
      // Hides while AI is off, not connected, or nothing was asked or stopped this week.
      return data.ai !== undefined;
    case "stockLog":
      return data.stockLog !== undefined;
    case "invitations":
      return (data.invitations?.length ?? 0) > 0;
    case "notPlaced":
      return (data.notPlaced?.products ?? 0) > 0 || (data.notPlaced?.fixtures ?? 0) > 0;
    case "published":
      return (data.published?.length ?? 0) > 0;
    case "changes":
      return (data.changes?.length ?? 0) > 0;
  }
}

/** Cards the viewer may see that have something to say, in order. */
export function shownCards(holder: Holder, data: HomeData): CardKey[] {
  return CARD_ORDER.filter((key) => cardAllowed(holder, key) && hasContent(key, data));
}
