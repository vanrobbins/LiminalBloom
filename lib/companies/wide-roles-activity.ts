// Company-wide role events in words (spec 0.7.1d, 5.3). Pure. The same kinds are logged twice: in every store's
// access_events (read on the store's Recent changes: "Mara (Acme) added Educator") and once in company_events
// (read on /company/roles: "Mara added the company-wide role Educator"). `detail.company` names the company.

import { isSwitch, SWITCH_TEXT } from "@/lib/access/switches";

type Detail = Record<string, unknown>;

export const WIDE_ROLE_EVENTS = ["wide_role_created", "wide_role_renamed", "wide_role_switches_changed", "wide_role_two_factor_changed", "wide_role_moved", "wide_role_deleted"] as const;

export const isWideRoleEvent = (event: string): boolean => (WIDE_ROLE_EVENTS as readonly string[]).includes(event);

const text = (detail: Detail, key: string, fallback: string) => (typeof detail[key] === "string" && detail[key] ? (detail[key] as string) : fallback);

function switchNames(detail: Detail, key: string): string {
  const list = Array.isArray(detail[key]) ? detail[key].filter(isSwitch) : [];
  return list.map((s) => SWITCH_TEXT[s].label).join(", ");
}

/** What happened to the role, without who did it. `where` names the people's side: "in all stores" reads on the company page. */
function what(event: string, detail: Detail, store: boolean): string {
  const role = text(detail, "role", "a role");
  const kind = store ? "" : "the company-wide role ";
  switch (event) {
    case "wide_role_created":
      return `added ${kind}${role}`;
    case "wide_role_renamed":
      return `renamed ${kind}${text(detail, "from", "a role")} to ${text(detail, "to", "a new name")}`;
    case "wide_role_switches_changed": {
      const on = switchNames(detail, "added");
      const off = switchNames(detail, "removed");
      const parts = [on ? `turned on ${on}` : "", off ? `turned off ${off}` : ""].filter(Boolean);
      return `changed ${kind}${role}${parts.length ? `: ${parts.join("; ")}` : ""}`;
    }
    case "wide_role_two_factor_changed":
      return detail.on === true ? `made ${kind}${role} require two-factor sign-in` : `stopped ${kind}${role} requiring two-factor sign-in`;
    case "wide_role_moved":
      return `moved ${kind}${role} ${detail.direction === "up" ? "above" : "below"} ${text(detail, "past", "another role")}`;
    case "wide_role_deleted": {
      const people = typeof detail.people === "number" ? detail.people : 0;
      return people > 0 ? `deleted ${kind}${role} and moved ${people === 1 ? "1 person" : `${people} people`} to ${text(detail, "movedTo", "another role")}` : `deleted ${kind}${role}`;
    }
    default:
      return "made a change";
  }
}

/** A store's Recent changes line: the company is named beside the person, as a company person acts through it. */
export function wideStoreEventText(event: string, actor: string, detail: Detail): string {
  const who = typeof detail.company === "string" && detail.company ? `${actor} (${detail.company})` : actor;
  return `${who} ${what(event, detail, true)}`;
}

/** The company page's line. */
export const wideCompanyEventText = (event: string, actor: string, detail: Detail): string => `${actor} ${what(event, detail, false)}`;
