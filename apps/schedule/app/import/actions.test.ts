import { beforeEach, describe, expect, it, vi } from "vitest";

import { sampleDay } from "@/lib/import/fixtures";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(), limit: vi.fn(), planAccess: vi.fn(), createPlan: vi.fn(), run: vi.fn(),
  createDay: vi.fn(), saveDay: vi.fn(), deleteDay: vi.fn(), saveCategories: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/auth", () => ({ limiter: { limit: mocks.limit } }));
vi.mock("@/lib/db", () => ({ getDb: () => ({ select: () => ({ from: () => ({ where: () => "q" }) }) }) }));
vi.mock("@/lib/plan-deps", () => ({ planDeps: () => ({ run: mocks.run }) }));
vi.mock("@liminal-bloom/scheduler/plans", async () => ({
  planAccess: mocks.planAccess, createPlan: mocks.createPlan,
  isPlanId: (await vi.importActual<typeof import("@liminal-bloom/scheduler/plans")>("@liminal-bloom/scheduler/plans")).isPlanId,
}));
vi.mock("@liminal-bloom/scheduler/server", () => ({ createDay: mocks.createDay, saveDay: mocks.saveDay, deleteDay: mocks.deleteDay, saveCategories: mocks.saveCategories }));

import { importSchedules } from "@/app/import/actions";

const P1 = "11111111-1111-4111-8111-111111111111";
const file = (name: string, date: string, body: unknown = sampleDay()) => ({ name, date, text: JSON.stringify(body) });

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.requireUser.mockResolvedValue({ user: { id: "u1", name: "Vee" } });
  mocks.limit.mockResolvedValue({ ok: true });
  mocks.planAccess.mockResolvedValue("editor");
  mocks.run.mockResolvedValue([[]]);
  mocks.saveCategories.mockResolvedValue({ ok: true });
  mocks.createDay.mockResolvedValue({ ok: true, dayId: "d1", version: 0 });
  mocks.saveDay.mockResolvedValue({ ok: true, version: 1 });
  mocks.deleteDay.mockResolvedValue({ ok: true });
});

describe("importSchedules", () => {
  it("takes a hit from the 10-an-hour import limit and stops when it is hit", async () => {
    await importSchedules({ planId: P1, files: [file("a.json", "2031-03-03")] });
    expect(mocks.limit).toHaveBeenCalledWith("u1", { name: "plan-import", max: 10, windowSec: 3600 });
    mocks.limit.mockResolvedValue({ ok: false });
    mocks.createDay.mockClear();
    expect(await importSchedules({ planId: P1, files: [file("a.json", "2031-03-03")] })).toMatchObject({ ok: false });
    expect(mocks.createDay).not.toHaveBeenCalled();
  });

  it("refuses a viewer and a stranger before any write", async () => {
    for (const role of ["viewer", null]) {
      mocks.planAccess.mockResolvedValue(role);
      expect(await importSchedules({ planId: P1, files: [file("a.json", "2031-03-03")] })).toMatchObject({ ok: false });
    }
    expect(await importSchedules({ planId: "nope", files: [file("a.json", "2031-03-03")] })).toMatchObject({ ok: false });
    expect(mocks.saveCategories).not.toHaveBeenCalled();
    expect(mocks.createDay).not.toHaveBeenCalled();
  });

  it("refuses too many files, a file over 256 KB and more than 2 MB in all", async () => {
    const many = Array.from({ length: 41 }, (_, i) => file(`${i}.json`, "2031-03-03"));
    expect(await importSchedules({ planId: P1, files: many })).toMatchObject({ ok: false });
    const big = { name: "big.json", date: "2031-03-03", text: " ".repeat(256 * 1024 + 1) };
    expect(await importSchedules({ planId: P1, files: [big] })).toMatchObject({ ok: false });
    const wide = Array.from({ length: 9 }, (_, i) => ({ name: `${i}.json`, date: "2031-03-03", text: " ".repeat(250 * 1024) }));
    expect(await importSchedules({ planId: P1, files: wide })).toMatchObject({ ok: false });
    expect(mocks.createDay).not.toHaveBeenCalled();
  });

  it("makes each day through createDay + saveDay with fresh ids, and adds the file's colours first", async () => {
    const out = await importSchedules({ planId: P1, files: [file("a.json", "2031-03-03")] });
    expect(out).toMatchObject({ ok: true, planId: P1, results: [{ name: "a.json", status: "imported" }] });
    expect(mocks.saveCategories.mock.calls[0][1].upserts.map((u: { name: string }) => u.name)).toEqual(["Refold", "Set"]);
    expect(mocks.createDay).toHaveBeenCalledWith(expect.anything(), { day: "2031-03-03", blocksToo: false });
    const sent = JSON.stringify(mocks.saveDay.mock.calls[0][1]);
    expect(sent).not.toMatch(/"(s1|s3|e1|c1|file-id-1)"/);
    expect(mocks.saveDay.mock.calls[0][1]).toMatchObject({ dayId: "d1", expectedVersion: 0, priorities: "Spring wall" });
  });

  it("skips a day that exists and a second file for the same date, and names a file that fails validation", async () => {
    mocks.createDay.mockResolvedValueOnce({ ok: false, reason: "exists", dayId: "x" });
    const bad = { ...sampleDay(), slots: [{ id: "s1", start: "09:00", end: "10:02" }], cells: {}, groupCells: {} };
    const out = await importSchedules({ planId: P1, files: [file("a.json", "2031-03-03"), file("b.json", "2031-03-03"), file("c.json", "2031-03-04"), file("d.json", "2031-03-05", bad), { name: "e.json", date: "", text: "{}" }] });
    expect(out).toMatchObject({ ok: true });
    const r = out.ok ? out.results : [];
    expect(r.map((x) => x.status)).toEqual(["skipped", "skipped", "imported", "failed", "failed"]);
    expect(r[0].message).toContain("already has a schedule");
    expect(r[1].message).toContain("another file");
    expect(r[3].message).toContain("5-minute");
    expect(r[4].message).toBe("This file isn't from the schedule app.");
    expect(mocks.createDay).toHaveBeenCalledTimes(2);
  });

  it("removes a day it made when the save is refused", async () => {
    mocks.saveDay.mockResolvedValue({ ok: false, reason: "invalid", issues: ["Nope."] });
    const out = await importSchedules({ planId: P1, files: [file("a.json", "2031-03-03")] });
    expect(out).toMatchObject({ ok: true, results: [{ status: "failed", message: "Nope." }] });
    expect(mocks.deleteDay).toHaveBeenCalledWith(expect.anything(), { dayId: "d1", expectedVersion: 0 });
  });

  it("makes a new schedule for 'new' and uses the plan it answers with", async () => {
    mocks.createPlan.mockResolvedValue({ ok: true, id: P1 });
    const out = await importSchedules({ planId: "new", name: "Imported", timeZone: "UTC", files: [file("a.json", "2031-03-03")] });
    expect(mocks.createPlan).toHaveBeenCalledWith(expect.anything(), "u1", { name: "Imported", timeZone: "UTC" });
    expect(out).toMatchObject({ ok: true, planId: P1 });
    mocks.createPlan.mockResolvedValue({ ok: false, error: "invalid" });
    expect(await importSchedules({ planId: "new", name: "", timeZone: "UTC", files: [file("a.json", "2031-03-03")] })).toMatchObject({ ok: false });
  });

  it("shows the refusal message, and says so when the empty day can't be removed", async () => {
    mocks.saveDay.mockResolvedValue({ ok: false, reason: "refused", message: "Plan full." });
    let out = await importSchedules({ planId: P1, files: [file("a.json", "2031-03-03")] });
    expect(out).toMatchObject({ results: [{ status: "failed", message: "Plan full." }] });
    mocks.deleteDay.mockResolvedValue({ ok: false, reason: "conflict" });
    out = await importSchedules({ planId: P1, files: [file("a.json", "2031-03-03")] });
    expect(out.ok && out.results[0].message).toContain("exists but is empty");
  });

  it("makes no new schedule when no file is good, and turns a thrown file into a failed row", async () => {
    const out = await importSchedules({ planId: "new", name: "X", timeZone: "UTC", files: [{ name: "a.json", date: "2031-03-03", text: "nope" }] });
    expect(out).toMatchObject({ ok: true, planId: "", results: [{ status: "failed" }] });
    expect(mocks.createPlan).not.toHaveBeenCalled();
    mocks.createDay.mockRejectedValueOnce(new Error("boom"));
    const again = await importSchedules({ planId: P1, files: [file("a.json", "2031-03-03"), file("b.json", "2031-03-04")] });
    expect(again.ok && again.results.map((r) => r.status)).toEqual(["failed", "imported"]);
  });

  it("adds colours only for files that pass", async () => {
    const bad = { ...sampleDay(), categories: [{ id: "c1", label: "Only bad", hue: 5 }], cells: { e2: { s1: { label: "x", cat: "c1", span: 1 } } }, slots: [{ id: "s1", start: "09:00", end: "10:02" }], groupCells: {} };
    await importSchedules({ planId: P1, files: [file("bad.json", "2031-03-03", bad)] });
    expect(mocks.saveCategories).not.toHaveBeenCalled();
  });
});
