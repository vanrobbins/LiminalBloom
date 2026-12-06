"use server";

// Asking for a company and withdrawing the ask (spec 0.7.1 5.1). Any signed-in account may, and the people who
// ask are mostly the ones with no store, so there is no switch to hold (app/server-actions-guard.test.ts says
// why). The person is always the session's; of the browser only the name and a request id are read.

import { appRules } from "@liminal-bloom/services/limits";

import { limiter } from "@/lib/auth";
import { sendRequest, type SendOutcome, withdrawRequest, type WithdrawOutcome } from "@/lib/companies/request";
import type { TooMany } from "@/lib/companies/request-rules";
import { sendUpgradeRequest, type UpgradeSendOutcome } from "@/lib/companies/request-upgrade";
import { requireSignedIn } from "@/lib/current-member";

/** Sends and withdrawals share one hourly count per person, so a send-withdraw loop cannot fill the admin queue. */
async function withinLimit(userId: string): Promise<boolean> {
  return (await limiter.limit(`company-request:${userId}`, appRules.companyRequestHour)).ok;
}

export async function sendCompanyRequestAction(name: unknown): Promise<SendOutcome | TooMany> {
  const current = await requireSignedIn();
  if (!(await withinLimit(current.user.id))) return { status: "too-many" };
  return sendRequest(current.user.id, name);
}

export async function withdrawCompanyRequestAction(id: unknown): Promise<WithdrawOutcome | TooMany> {
  const current = await requireSignedIn();
  if (typeof id !== "string" || id === "" || id.length > 100) return { status: "gone" };
  if (!(await withinLimit(current.user.id))) return { status: "too-many" };
  return withdrawRequest(current.user.id, id);
}

/** Asking to make the person's own standalone store a company (0.8.10). The store id is only a lookup: the send statement holds every rule. */
export async function sendUpgradeRequestAction(storeId: unknown, name: unknown): Promise<UpgradeSendOutcome | TooMany> {
  const current = await requireSignedIn();
  // A paused person or one who still needs two-step sign-in cannot ask: the owner role needs it, and a paused store stays cut off.
  if (current.kind === "needs-two-factor") return { status: "refused", reason: "two-factor" };
  if (current.kind === "paused") return { status: "refused", reason: "paused" };
  if (typeof storeId !== "string" || storeId === "" || storeId.length > 200) return { status: "refused", reason: "store-gone" };
  if (!(await withinLimit(current.user.id))) return { status: "too-many" };
  return sendUpgradeRequest(current.user.id, storeId, name);
}
