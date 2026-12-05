// Which Home cards a viewer may see and which reads the loader must run for
// them (spec 0.7.0.6 sections 4 and 5.4). Pure, no server imports. Gating tests
// switches, never role names. A hidden card leaves no gap, and a viewer without
// a switch is never sent the data (the loader asks `readsFor` first).

import { can, type Holder } from "@/lib/access/can";
import type { Switch } from "@/lib/access/switches";

import type { CardKey, HomeData } from "./types";

/** One order for every role. My Day (0.8.3) follows "Set up the store" in Floor view; VM view lifts it above the search. "Sold out on display" follows "Planograms to finish": both are floor work for those who draft (0.7.0.9). Tasks (0.8.1): "Your tasks" and "Team tasks" follow "Set up the store". VM time (0.8.2) follows "Team tasks". Review (0.7.5): the publishers' queue follows "Planograms to finish", the sender's own rounds follow "Sold out". */
export const CARD_ORDER: readonly CardKey[] = ["setup", "myDay", "yourTasks", "teamTasks", "vmTime", "planograms", "review", "soldOut", "drafts", "invitations", "notPlaced", "published", "changes"];

/** Each card is allowed when the viewer holds any of these. */
const CARD_SWITCHES: Record<CardKey, readonly Switch[]> = {
  setup: ["layout.edit", "products.edit", "people.manage"],
  myDay: ["view"],
  yourTasks: ["view"],
  teamTasks: ["tasks.manage"],
  vmTime: ["schedule.edit"],
  planograms: ["planograms.draft", "planograms.publish"],
  review: ["planograms.publish"],
  soldOut: ["planograms.draft"],
  drafts: ["planograms.draft"],
  invitations: ["people.manage"],
  notPlaced: ["planograms.draft"],
  published: ["view"],
  changes: ["roles.manage"],
};

const holdsAny = (holder: Holder, switches: readonly Switch[]) => switches.some((s) => can(holder, s));

export function cardAllowed(holder: Holder, key: CardKey): boolean {
  return holdsAny(holder, CARD_SWITCHES[key]);
}

export type Reads = { tasks: boolean; teamTasks: boolean; vmTime: boolean; planograms: boolean; summaries: boolean; invitations: boolean; activity: boolean; soldOut: boolean; review: boolean; drafts: boolean; batch: boolean };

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
    soldOut: can(holder, "planograms.draft"),
    // The review queue for publishers; the viewer's own sent drafts for drafters.
    review: can(holder, "planograms.publish"),
    drafts: can(holder, "planograms.draft"),
    batch: true,
  };
}

function hasContent(key: CardKey, data: HomeData): boolean {
  switch (key) {
    case "setup":
      return (data.setup?.length ?? 0) > 0;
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
      return (data.soldOut?.products ?? 0) > 0;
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
