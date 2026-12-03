import { describe, expect, it } from "vitest";

import { deleteInput, taskInput, updateInput } from "./schemas";
import { TASK_WORDS } from "./words";

const base = { title: "Reset the front table", note: null, link: null, assigneeId: null, dueDate: null };
const id = "3f0f3c04-8f4c-4d0c-9d0e-6b3b2e0a1c11";
const message = (r: { success: boolean; error?: { issues: { message: string }[] } }) => (r.success ? null : r.error?.issues[0].message);

describe("taskInput", () => {
  it("trims the title and turns a blank note into null", () => {
    const out = taskInput.parse({ ...base, title: "  Reset  ", note: "   " });
    expect(out.title).toBe("Reset");
    expect(out.note).toBeNull();
  });

  it("says why a title is refused", () => {
    expect(message(taskInput.safeParse({ ...base, title: "   " }))).toBe(TASK_WORDS.titleEmpty);
    expect(message(taskInput.safeParse({ ...base, title: "x".repeat(121) }))).toBe(TASK_WORDS.titleLong);
    expect(taskInput.safeParse({ ...base, title: "x".repeat(120) }).success).toBe(true);
  });

  it("caps the note at 500 characters", () => {
    expect(message(taskInput.safeParse({ ...base, note: "x".repeat(501) }))).toBe(TASK_WORDS.noteLong);
    expect(taskInput.safeParse({ ...base, note: "x".repeat(500) }).success).toBe(true);
  });

  it("takes a link of a planogram, with or without its Quick Adjust, and nothing else", () => {
    expect(taskInput.safeParse({ ...base, link: { planogramId: id, adjustmentId: null } }).success).toBe(true);
    expect(taskInput.safeParse({ ...base, link: { planogramId: id, adjustmentId: id } }).success).toBe(true);
    expect(taskInput.safeParse({ ...base, link: { adjustmentId: id } }).success).toBe(false);
    expect(taskInput.safeParse({ ...base, link: { planogramId: "nope", adjustmentId: null } }).success).toBe(false);
  });

  it("takes a plain date or none", () => {
    expect(taskInput.safeParse({ ...base, dueDate: "2026-12-05" }).success).toBe(true);
    expect(taskInput.safeParse({ ...base, dueDate: "Dec 5" }).success).toBe(false);
  });

  it("never takes a store or a person acting: those keys are dropped", () => {
    const out = taskInput.parse({ ...base, storeId: "other", createdBy: "x" });
    expect(out).not.toHaveProperty("storeId");
    expect(out).not.toHaveProperty("createdBy");
  });
});

describe("update and delete inputs", () => {
  it("need an id and a version of 1 or more", () => {
    expect(updateInput.safeParse({ ...base, id, expectedVersion: 1 }).success).toBe(true);
    expect(updateInput.safeParse({ ...base, id, expectedVersion: 0 }).success).toBe(false);
    expect(deleteInput.safeParse({ id: "nope", expectedVersion: 1 }).success).toBe(false);
  });
});
