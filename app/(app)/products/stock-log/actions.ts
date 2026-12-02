"use server";

// The weekly stock log (0.7.4 spec §4.1, §5.1b). Submitting holds stock.report; reading holds view, like the
// products screens. The store, the actor and the time zone come from the session, never the request; the
// browser's matched rows are re-checked against the store in lib/stock/report.ts.

import { requireSwitchForAction } from "@/lib/current-member";
import { stockCatalog, stockHistory } from "@/lib/stock/history";
import { currentLogFor, lastMapping, stockLogLines, stockLogs, thisWeeksLog } from "@/lib/stock/stock-logs";
import { submitStockLog, type SubmitOutcome } from "@/lib/stock/report";
import { storeTimezone } from "@/lib/store-settings";
import { z } from "zod";

export type SubmitReply = SubmitOutcome | { status: "forbidden" };

export async function submitStockLogAction(payload: unknown): Promise<SubmitReply> {
  const check = await requireSwitchForAction("stock.report");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { activeStoreId, user } = check.member;
  return submitStockLog(activeStoreId, { userId: user.id, name: user.name }, payload);
}

export async function stockHistoryAction(productId: unknown, offset: unknown = 0) {
  const check = await requireSwitchForAction("view");
  if (check.status === "forbidden" || !z.uuid().safeParse(productId).success) return null;
  const skip = z.int().min(0).max(10_000).safeParse(offset);
  const storeId = check.member.activeStoreId;
  // The zone rides along: the history's "Mon" is the store's day, not the device's.
  const [history, zone] = await Promise.all([stockHistory(storeId, productId as string, { offset: skip.success ? skip.data : 0 }), storeTimezone(storeId)]);
  return { ...history, zone };
}

export async function stockLogsAction() {
  const check = await requireSwitchForAction("view");
  return check.status === "forbidden" ? null : stockLogs(check.member.activeStoreId);
}

export async function stockLogLinesAction(reportId: unknown, query: unknown = "", offset: unknown = 0) {
  const check = await requireSwitchForAction("view");
  if (check.status === "forbidden" || !z.uuid().safeParse(reportId).success) return null;
  const text = z.string().max(100).safeParse(query);
  const skip = z.int().min(0).max(10_000).safeParse(offset);
  return stockLogLines(check.member.activeStoreId, reportId as string, { query: text.success ? text.data : "", offset: skip.success ? skip.data : 0 });
}

export async function stockLogSetupAction() {
  const check = await requireSwitchForAction("view");
  if (check.status === "forbidden") return null;
  const storeId = check.member.activeStoreId;
  const zone = await storeTimezone(storeId);
  const [thisWeek, mapping, catalog] = await Promise.all([thisWeeksLog(storeId, zone), lastMapping(storeId), stockCatalog(storeId)]);
  return { zone, thisWeek, mapping, catalog };
}

export async function currentLogForAction(week: unknown) {
  const check = await requireSwitchForAction("view");
  if (check.status === "forbidden" || !z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(week).success) return null;
  return currentLogFor(check.member.activeStoreId, week as string);
}
