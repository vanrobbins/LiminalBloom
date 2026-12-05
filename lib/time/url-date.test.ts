import { describe, expect, it } from "vitest";

import { isUrlDate } from "./url-date";

describe("isUrlDate", () => {
  it("accepts ordinary dates and rejects extreme years and junk", () => {
    expect(isUrlDate("2026-12-09")).toBe(true);
    expect(isUrlDate("9999-12-25")).toBe(false);
    expect(isUrlDate("0000-01-01")).toBe(false);
    expect(isUrlDate("1899-12-31")).toBe(false);
    expect(isUrlDate("2026-02-30")).toBe(false);
  });
});
