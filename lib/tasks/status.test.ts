import { describe, expect, it } from "vitest";

import { compareTasks, sortTasks, taskStatus } from "./status";
import type { TaskState } from "./types";

const TODAY = "2026-12-03";
const t = (title: string, state: TaskState, dueDate: string | null, completedAt: Date | null = null) => ({ title, state, dueDate, completedAt });

describe("taskStatus", () => {
  it("is not overdue on the due day", () => {
    expect(taskStatus(t("a", "not_started", TODAY), TODAY)).toBe("not_started");
    expect(taskStatus(t("a", "in_progress", TODAY), TODAY)).toBe("in_progress");
  });

  it("is overdue the day after", () => {
    expect(taskStatus(t("a", "not_started", "2026-12-02"), TODAY)).toBe("overdue");
  });

  it("is overdue even when started", () => {
    expect(taskStatus(t("a", "in_progress", "2026-12-02"), TODAY)).toBe("overdue");
  });

  it("never calls a complete task overdue", () => {
    expect(taskStatus(t("a", "complete", "2026-11-01", new Date()), TODAY)).toBe("complete");
  });

  it("is the stored state with no due date", () => {
    expect(taskStatus(t("a", "not_started", null), TODAY)).toBe("not_started");
  });
});

describe("compareTasks", () => {
  it("runs overdue (oldest first), in progress, not started by due date (undated last), then title", () => {
    const rows = [
      t("Zeta", "not_started", null),
      t("Beta", "not_started", "2026-12-10"),
      t("Alpha", "not_started", "2026-12-05"),
      t("Mid", "in_progress", "2026-12-04"),
      t("Late", "not_started", "2026-12-02"),
      t("Later", "in_progress", "2026-12-01"),
      t("Done", "complete", "2026-11-01", new Date("2026-12-01T10:00:00Z")),
    ];
    expect(sortTasks(rows, TODAY).map((r) => r.title)).toEqual(["Later", "Late", "Mid", "Alpha", "Beta", "Zeta", "Done"]);
  });

  it("orders ties by title, the way names sort (Rack 2 before Rack 10)", () => {
    expect(compareTasks(t("Rack 2", "not_started", null), t("Rack 10", "not_started", null), TODAY)).toBeLessThan(0);
  });

  it("lists complete tasks newest first", () => {
    const old = t("Old", "complete", null, new Date("2026-11-01T00:00:00Z"));
    const fresh = t("Fresh", "complete", null, new Date("2026-12-02T00:00:00Z"));
    expect(sortTasks([old, fresh], TODAY).map((r) => r.title)).toEqual(["Fresh", "Old"]);
  });
});
