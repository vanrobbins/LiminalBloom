import { describe, expect, it } from "vitest";

import { conflictLabel, isDuplicateId, isDuplicateOf } from "./conflict";

const id = "123e4567-e89b-12d3-a456-426614174000";
const wrapped = (message: string) => new Error("Failed query", { cause: new Error(message) });

describe("conflictLabel", () => {
  it("finds a day or colour label anywhere in the cause chain", () => {
    expect(conflictLabel(wrapped(`layout_conflict:schedule:${id}`))).toBe(`schedule:${id}`);
    expect(conflictLabel(wrapped(`layout_conflict:schedule_category:${id}`))).toBe(`schedule_category:${id}`);
  });
  it("ignores other labels and other errors", () => {
    expect(conflictLabel(wrapped(`layout_conflict:${id}`))).toBeNull();
    expect(conflictLabel(new Error("boom"))).toBeNull();
    expect(conflictLabel("text")).toBeNull();
  });
});

describe("duplicate keys", () => {
  it("only a primary key counts as a reused id", () => {
    expect(isDuplicateId(wrapped('duplicate key value violates unique constraint "schedule_slots_pkey"'))).toBe(true);
    expect(isDuplicateId(wrapped('duplicate key value violates unique constraint "schedules_store_day"'))).toBe(false);
  });
  it("names a constraint exactly", () => {
    expect(isDuplicateOf(wrapped('duplicate key value violates unique constraint "schedules_store_day"'), "schedules_store_day")).toBe(true);
    expect(isDuplicateOf(wrapped('duplicate key value violates unique constraint "schedules_store_day"'), "schedules_store")).toBe(false);
  });
});
