// A task as the screens are given it, for component tests.

import type { TaskRow } from "@/lib/tasks/types";

export const TODAY = "2026-12-03";

export function task(over: Partial<TaskRow> = {}): TaskRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Reset the front table",
    note: null,
    state: "not_started",
    dueDate: null,
    startedAt: null,
    completedAt: null,
    completedByName: null,
    setVersion: null,
    createdByName: "Mia Manager",
    createdAt: new Date("2026-12-01T15:00:00Z"),
    version: 1,
    assigneeId: null,
    assigneeName: null,
    leftStore: false,
    planogramId: null,
    adjustmentId: null,
    fixtureId: null,
    fixtureName: null,
    floor: null,
    ...over,
  };
}

/** Linked to Table 1, whose Version 4 is published. */
export const linked = (over: Partial<TaskRow> = {}) =>
  task({ planogramId: "p1", fixtureId: "f1", fixtureName: "Table 1", floor: { kind: "planogram", published: 4, set: null }, ...over });
