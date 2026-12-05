// Which top the Hub opens to (0.8.3 spec §4.5). Pure. The time rule decides each visit; `?view` overrides one visit.

import type { VmWindow } from "@liminal-bloom/scheduler/person-day";

export type HubView = "floor" | "vm";

/** Someone with no blocks today has only the Floor Hub, whatever the URL says. */
export function hubView(param: string | string[] | undefined, window: VmWindow): HubView {
  if (window === "none") return "floor";
  const asked = Array.isArray(param) ? param[0] : param;
  if (asked === "floor" || asked === "vm") return asked;
  return window === "during" ? "vm" : "floor";
}
