// What a store delete may say and when the typed name counts (0.8.10 spec §2, §4.2). Pure, so the dialog, the actions and the tests share it.

import type { StoreDeletionCounts } from "@/db/schema/stores";

/** Trimmed and case ignored, on the server too. An empty name never matches. */
export function nameMatches(typed: unknown, actual: string): boolean {
  return typeof typed === "string" && typed.trim() !== "" && typed.trim().toLowerCase() === actual.trim().toLowerCase();
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The body of the dialog: "412 products, 38 planograms, 9 people's access, its stock history and its images." A company store keeps its catalog. */
export function whatGoes(counts: StoreDeletionCounts | null, inCompany: boolean): string {
  if (inCompany || !counts) return "its stock, places and images (the company catalog stays)";
  return `${plural(counts.products, "product", "products")}, ${plural(counts.planograms, "planogram", "planograms")}, ${counts.people === 1 ? "1 person's" : `${counts.people.toLocaleString("en-US")} people's`} access, its stock history and its images`;
}

export const DELETE_TEXT = {
  notAllowed: "Only the Store Manager can delete this store.",
  companyNotAllowed: "Your role can't change the company's structure.",
  company: "This is a company store. Delete it from the company page.",
  name: "The name doesn't match.",
  password: "That password isn't right.",
  locked: "Too many wrong tries. Wait a few minutes and try again.",
  tooMany: "Too many deletes this hour. Try again later.",
  changed: "This store changed. Reload and try again.",
  gone: "This store is already gone.",
  input: "Type the store's name and your password.",
  reason: "Give a reason of 3 to 300 characters.",
} as const;

export type DeleteReply = { status: "deleted"; name: string } | { status: "refused"; message: string; field?: "name" | "password" };
