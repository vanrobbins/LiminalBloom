// The words people see for each Home card (0.8.5 spec §2): every card's title lives here, so the
// roles editor's "On the Hub:" line and the cards themselves never drift apart.

import type { CardKey } from "./types";

export const CARD_TITLE: Record<CardKey, string> = {
  setup: "Set up the store",
  myDay: "My Day",
  yourTasks: "Your tasks",
  drafts: "Your drafts",
  teamTasks: "Team tasks",
  review: "Waiting for review",
  planograms: "Planograms to finish",
  vmTime: "VM time",
  soldOut: "Sold out",
  stockLog: "Weekly stock log",
  invitations: "Invitations waiting",
  notPlaced: "Not placed yet",
  onSale: "On sale",
  ai: "AI this week",
  published: "Recently published",
  changes: "Recent changes",
};
