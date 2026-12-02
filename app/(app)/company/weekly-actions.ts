"use server";

// /company's Weekly logs (0.7.9 F-S1): another week's rows, and one sent log's lines. company.stock, from the session: the
// company is the person's own, a regional manager reads their region only. The week is checked here; the store and the
// report are checked against the company and region in lib/stock/weekly-logs.ts, never taken as given.

import { z } from "zod";

import { requireCompanyForAction } from "@/lib/companies/guard";
import { isValidWeek } from "@/lib/stock/week";
import { companyLogLines, weeklyLogs, type WeeklyLogRow } from "@/lib/stock/weekly-logs";

// The latest zone on earth: a week is valid if it has begun anywhere a store could be.
const LATEST_ZONE = "Pacific/Kiritimati";

export async function weeklyLogsAction(week: unknown): Promise<WeeklyLogRow[] | null> {
  const check = await requireCompanyForAction("company.stock");
  if (check.status === "forbidden" || typeof week !== "string" || !isValidWeek(week, LATEST_ZONE)) return null;
  const { company } = check.person;
  return weeklyLogs(company.id, company.role === "regional_manager" ? (company.regionId ?? "") : null, week);
}

export async function companyLogLinesAction(storeId: unknown, reportId: unknown, query: unknown = "", offset: unknown = 0) {
  const check = await requireCompanyForAction("company.stock");
  const ids = z.tuple([z.string().min(1).max(200), z.uuid()]).safeParse([storeId, reportId]);
  if (check.status === "forbidden" || !ids.success) return null;
  const { company } = check.person;
  const text = z.string().max(100).safeParse(query);
  const skip = z.int().min(0).max(10_000).safeParse(offset);
  return companyLogLines(company.id, company.role === "regional_manager" ? (company.regionId ?? "") : null, ids.data[0], ids.data[1], {
    query: text.success ? text.data : "",
    offset: skip.success ? skip.data : 0,
  });
}
