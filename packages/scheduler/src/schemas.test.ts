import { describe, expect, it } from "vitest";

import { categoriesChange, dayChange, minutes, newDay } from "./schemas";

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const empty = { slots: { upserts: [], deletes: [] }, people: { upserts: [], deletes: [] }, blocks: { upserts: [], deletes: [] }, links: { adds: [], removes: [] } };
const base = { dayId: u(1), expectedVersion: 1, ...empty };

describe("schemas", () => {
  it("takes minutes on 5-minute steps only", () => {
    expect(minutes.safeParse(425).success).toBe(true);
    expect(minutes.safeParse(427).success).toBe(false);
    expect(minutes.safeParse(1445).success).toBe(false);
  });
  it("accepts an empty change and rejects a bad id", () => {
    expect(dayChange.safeParse(base).success).toBe(true);
    expect(dayChange.safeParse({ ...base, dayId: "nope" }).success).toBe(false);
  });
  it("caps arrays and text", () => {
    const slots = Array.from({ length: 49 }, (_, i) => ({ id: u(i + 10), startsAt: 0, endsAt: 5 }));
    expect(dayChange.safeParse({ ...base, slots: { upserts: slots, deletes: [] } }).success).toBe(false);
    expect(dayChange.safeParse({ ...base, priorities: "x".repeat(201) }).success).toBe(false);
    const block = { id: u(2), startSlotId: u(3), span: 1, label: "Connect", note: null, categoryId: null, wholeTeam: true, personIds: [] };
    expect(dayChange.safeParse({ ...base, blocks: { upserts: [block], deletes: [] } }).success).toBe(true);
    expect(dayChange.safeParse({ ...base, blocks: { upserts: [{ ...block, label: " " }], deletes: [] } }).success).toBe(false);
    expect(dayChange.safeParse({ ...base, blocks: { upserts: [{ ...block, span: 49 }], deletes: [] } }).success).toBe(false);
  });
  it("checks new days and colours", () => {
    expect(newDay.safeParse({ day: "2026-12-09", blocksToo: false }).success).toBe(true);
    expect(newDay.safeParse({ day: "2026-02-30", blocksToo: false }).success).toBe(false);
    const row = { id: u(1), name: "Set", hue: 150, position: 0, expectedVersion: null };
    expect(categoriesChange.safeParse({ upserts: [row], deletes: [] }).success).toBe(true);
    expect(categoriesChange.safeParse({ upserts: [{ ...row, hue: 360 }], deletes: [] }).success).toBe(false);
    expect(categoriesChange.safeParse({ upserts: Array.from({ length: 25 }, (_, i) => ({ ...row, id: u(i + 5) })), deletes: [] }).success).toBe(false);
  });
});
