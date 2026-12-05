// Import Electron schedule files into a personal schedule (0.8.4d, spec §7.4). Signed-in user -> the 10-an-hour import
// limit -> owner or editor of the plan (or a new plan) -> each file is read again here (the browser's preview is not
// trusted) and made a day through the package's createDay + saveDay, so every rule and cap of a normal save applies.

"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { diff } from "@liminal-bloom/scheduler/diff";
import { createPlan, isPlanId, planAccess } from "@liminal-bloom/scheduler/plans";
import { scheduleCategories } from "@liminal-bloom/scheduler/schema";
import { createDay, deleteDay, saveCategories, saveDay, type Queries } from "@liminal-bloom/scheduler/server";
import { dayLabel, isDate } from "@liminal-bloom/scheduler/time";
import { appRules } from "@liminal-bloom/services/limits";

import { limiter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { MAX_FILE_BYTES, MAX_FILES, MAX_TOTAL_BYTES, parseElectron, type ElectronFile } from "@/lib/import/electron";
import { planColours, wantedColours } from "@/lib/import/colours";
import { fold } from "@/lib/import/fold";
import { planDeps } from "@/lib/plan-deps";
import { requireUser } from "@/lib/session";

export type ImportInput = { planId: string; name?: string; timeZone?: string; files: { name: string; text: string; date: string }[] };
export type FileResult = { name: string; status: "imported" | "skipped" | "failed"; message: string };
export type ImportResult = { ok: true; planId: string; results: FileResult[] } | { ok: false; error: string };

const fail = (error: string): ImportResult => ({ ok: false, error });
const str = (v: unknown) => (typeof v === "string" ? v : "");
const validDate = (d: string) => isDate(d) && Number(d.slice(0, 4)) >= 1900 && Number(d.slice(0, 4)) <= 9000;

export async function importSchedules(input: ImportInput): Promise<ImportResult> {
  const { user } = await requireUser("/import");
  if (!(await limiter.limit(user.id, appRules.planImportHour)).ok) return fail("You have imported a lot this hour. Try again in a few minutes.");

  const files = Array.isArray(input?.files) ? input.files.map((f) => ({ name: str(f?.name).slice(0, 200), text: str(f?.text), date: str(f?.date) })) : [];
  if (files.length < 1 || files.length > MAX_FILES) return fail(`Pick 1 to ${MAX_FILES} files.`);
  const sizes = files.map((f) => new TextEncoder().encode(f.text).length);
  if (sizes.some((n) => n > MAX_FILE_BYTES) || sizes.reduce((a, b) => a + b, 0) > MAX_TOTAL_BYTES) return fail("The files are too big: up to 256 KB each and 2 MB in all.");

  const db = getDb();
  let planId = str(input.planId);
  if (planId !== "new") {
    const role = isPlanId(planId) ? await planAccess(db, planId, user.id) : null;
    if (role !== "owner" && role !== "editor") return fail("You can't change that schedule.");
  }

  // Read and fold every file first (colours do not change whether a day folds), so a new schedule is made only if one file is good.
  const results: FileResult[] = files.map((f) => ({ name: f.name, status: "failed", message: "" }));
  const good: { i: number; date: string; file: ElectronFile }[] = [];
  const used = new Set<string>();
  files.forEach((f, i) => {
    const done = (status: FileResult["status"], message: string) => { results[i] = { name: f.name, status, message }; };
    try {
      const parsed = parseElectron(f.text);
      if (!parsed.ok) return done("failed", parsed.error);
      if (!validDate(f.date)) return done("failed", "Pick a date for this file.");
      if (used.has(f.date)) return done("skipped", `${dayLabel(f.date)} is in another file you picked.`);
      const folded = fold(parsed.file, new Map());
      if (!folded.ok) return done("failed", folded.error);
      used.add(f.date);
      good.push({ i, date: f.date, file: parsed.file });
    } catch {
      done("failed", "Couldn't read this file.");
    }
  });
  if (good.length === 0 && planId === "new") return { ok: true, planId: "", results };

  if (planId === "new") {
    const made = await createPlan(db, user.id, { name: str(input.name), timeZone: str(input.timeZone) });
    if (!made.ok || !made.id) return fail("Use a name of 1 to 60 characters and a time zone from the list, and remember you can own up to 20 schedules.");
    planId = made.id;
  }
  const role = isPlanId(planId) ? await planAccess(db, planId, user.id) : null;
  if (role !== "owner" && role !== "editor") return fail("You can't change that schedule.");
  const deps = planDeps(planId, role, { id: user.id, name: user.name || "Someone" });

  const [existing] = (await deps.run([db.select({ id: scheduleCategories.id, name: scheduleCategories.name }).from(scheduleCategories).where(eq(scheduleCategories.planId, planId))] as unknown as Queries)) as unknown as { id: string; name: string }[][];
  const { ids, adds } = planColours(existing, wantedColours(good.map((g) => g.file)));
  if (adds.length > 0) {
    const saved = await saveCategories(deps, { upserts: adds.map((a) => ({ ...a, expectedVersion: null })), deletes: [] });
    if (!saved.ok) return fail("Couldn't add the colours from the files. Try again.");
  }

  for (const g of good) {
    const name = files[g.i].name;
    const done = (status: FileResult["status"], message: string) => { results[g.i] = { name, status, message }; };
    const when = dayLabel(g.date);
    try {
      const folded = fold(g.file, ids);
      if (!folded.ok) { done("failed", folded.error); continue; }
      const made = await createDay(deps, { day: g.date, blocksToo: false });
      if (!made.ok) { done(made.reason === "exists" ? "skipped" : "failed", made.reason === "exists" ? `${when} already has a schedule.` : "message" in made ? made.message : "Couldn't make the day."); continue; }
      const empty = { ...folded.day, priorities: null, slots: [], people: [], blocks: [] };
      const { priorities, ...changes } = diff(empty, folded.day);
      const saved = await saveDay(deps, { dayId: made.dayId, expectedVersion: made.version, ...changes, ...(priorities !== undefined && { priorities }) });
      if (saved.ok) { done("imported", `${when}: ${folded.stats.blocks} blocks, ${folded.stats.people} people.`); continue; }
      const why = saved.reason === "invalid" ? saved.issues[0] ?? "Couldn't save the day." : saved.reason === "refused" ? saved.message : "Couldn't save the day.";
      const removed = await deleteDay(deps, { dayId: made.dayId, expectedVersion: made.version });
      done("failed", removed.ok ? why : `${why} ${when} now exists but is empty; delete it from the schedule.`);
    } catch {
      done("failed", "Couldn't import this file.");
    }
  }
  revalidatePath("/");
  if (planId !== "") revalidatePath(`/s/${planId}`);
  return { ok: true, planId, results };
}
