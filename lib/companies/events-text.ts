// Recent changes in words (spec 0.7.1 6.2). Pure: the company's own events read "Ana added the region North";
// Liminal Bloom's read "Liminal Bloom paused Acme: reason" and never name an admin (DECISIONS 11-11).

import { isWideRoleEvent, wideCompanyEventText } from "./wide-roles-activity";

export type EventRow = { event: string; actorName: string; detail: Record<string, unknown>; reason?: string };

const str = (v: unknown, fallback: string) => (typeof v === "string" && v !== "" ? v : fallback);

/** One company event as a sentence without a date. */
export function companyEventText({ event, actorName, detail }: EventRow): string {
  switch (event) {
    case "company_renamed":
      return `${actorName} renamed the company from ${str(detail.from, "its old name")} to ${str(detail.to, "a new name")}`;
    case "region_added":
      return `${actorName} added the region ${str(detail.name, "a region")}`;
    case "region_renamed":
      return `${actorName} renamed the region ${str(detail.from, "a region")} to ${str(detail.to, "a new name")}`;
    case "region_deleted":
      return `${actorName} deleted the region ${str(detail.name, "a region")}`;
    case "store_added":
      return `${actorName} added ${str(detail.store, "a store")} to ${str(detail.region, "No region")}`;
    case "store_deleted":
      return `${actorName} deleted the store ${str(detail.store, "a store")}`;
    case "store_moved":
      return `${actorName} moved ${str(detail.store, "a store")} from ${str(detail.from, "No region")} to ${str(detail.to, "No region")}`;
    case "volume_group_added":
      return `${actorName} added the volume group ${str(detail.name, "a volume group")}`;
    case "volume_group_renamed":
      return `${actorName} renamed the volume group ${str(detail.from, "a volume group")} to ${str(detail.to, "a new name")}`;
    case "volume_group_deleted":
      return `${actorName} deleted the volume group ${str(detail.name, "a volume group")}`;
    case "store_volume_set":
      return `${actorName} moved ${str(detail.store, "a store")} from ${str(detail.from, "No volume group")} to ${str(detail.to, "No volume group")}`;
    case "region_climate_set":
      return `${actorName} set the climate of ${str(detail.region, "a region")} from ${str(detail.from, "none")} to ${str(detail.to, "none")}`;
    case "store_climate_set":
      return `${actorName} set the climate of ${str(detail.store, "a store")} from ${str(detail.from, "same as its region")} to ${str(detail.to, "same as its region")}`;
    case "stock_sent":
      return `${actorName} sent ${str(detail.product, "a product")} to ${str(detail.target, "stores")}: ${Number(detail.reached) || 0} ${Number(detail.reached) === 1 ? "store" : "stores"} reached`;
    case "company_invitation_created":
      return `${actorName} invited ${str(detail.email, "someone")} as ${str(detail.role, "a company role")}${detail.region ? ` for ${str(detail.region, "a region")}` : ""}`;
    case "company_invitation_cancelled":
      return `${actorName} cancelled the invitation to ${str(detail.email, "someone")}`;
    case "company_invitation_declined":
      return `Invitation for ${str(detail.role, "a company role")} declined.`;
    case "company_role_given":
      return `${actorName} joined as ${str(detail.role, "a company role")}${detail.region ? ` for ${str(detail.region, "a region")}` : ""}`;
    case "company_region_changed":
      return `${actorName} moved ${str(detail.person, "a regional manager")} from ${str(detail.from, "No region")} to ${str(detail.to, "No region")}`;
    case "company_role_removed":
      return `${actorName} removed ${str(detail.person, "someone")} as ${str(detail.role, "a company role")}`;
    case "product_force_deleted":
      return `${actorName} force deleted the product ${str(detail.product, "a product")}`;
    case "ownership_handed_off":
      return `${actorName} handed ownership to ${str(detail.to, "another person")}`;
    default:
      return isWideRoleEvent(event) ? wideCompanyEventText(event, actorName, detail) : `${actorName} made a change`;
  }
}

/** One of Liminal Bloom's own events about the company (platform_events), shown to the owner. */
export function platformEventText({ event, reason }: EventRow, company: string): string {
  const why = reason ? `: ${reason}` : "";
  switch (event) {
    case "company_paused":
      return `Liminal Bloom paused ${company}${why}`;
    case "company_restored":
      return `Liminal Bloom restored ${company}${why}`;
    case "ownership_handed_off":
      return `Liminal Bloom handed ownership of ${company} to another person${why}`;
    case "company_approved":
      return `Liminal Bloom approved ${company}`;
    case "company_rejected":
      return `Liminal Bloom turned down the request for ${company}${why}`;
    default:
      return `Liminal Bloom made a change to ${company}${why}`;
  }
}
