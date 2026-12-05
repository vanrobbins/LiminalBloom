import { describe, expect, it } from "vitest";

import { addDays, dayLabel, formatMinutes, formatRange, fromTimeInput, isDate, isStep, toTimeInput, weekDates, weekStartOf } from "./time";

describe("minutes in words", () => {
  it("formats times", () => {
    expect(formatMinutes(420)).toBe("7:00 AM");
    expect(formatMinutes(450)).toBe("7:30 AM");
    expect(formatMinutes(0)).toBe("12:00 AM");
    expect(formatMinutes(720)).toBe("12:00 PM");
    expect(formatMinutes(1440)).toBe("12:00 AM");
    expect(formatMinutes(1075)).toBe("5:55 PM");
  });
  it("formats ranges, with one AM/PM when both share it", () => {
    expect(formatRange(420, 450)).toBe("7:00–7:30 AM");
    expect(formatRange(690, 720)).toBe("11:30 AM–12:00 PM");
  });
  it("reads and writes the time input value", () => {
    expect(fromTimeInput("07:30")).toBe(450);
    expect(fromTimeInput("24:00")).toBeNull();
    expect(fromTimeInput("7:30")).toBeNull();
    expect(toTimeInput(450)).toBe("07:30");
  });
  it("checks 5-minute steps", () => {
    expect(isStep(425)).toBe(true);
    expect(isStep(427)).toBe(false);
    expect(isStep(1445)).toBe(false);
    expect(isStep(-5)).toBe(false);
    expect(isStep(2.5)).toBe(false);
  });
});

describe("weeks", () => {
  it("finds the Monday, including Sunday and year end", () => {
    expect(weekStartOf("2026-12-09")).toBe("2026-12-07");
    expect(weekStartOf("2026-12-07")).toBe("2026-12-07");
    expect(weekStartOf("2026-12-13")).toBe("2026-12-07");
    expect(weekStartOf("2027-01-01")).toBe("2026-12-28");
    expect(weekStartOf("2024-03-01")).toBe("2024-02-26");
  });
  it("lists seven dates across a year end", () => {
    expect(weekDates("2026-12-28")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(addDays("2024-02-28", 2)).toBe("2024-03-01");
  });
  it("labels and checks dates", () => {
    expect(dayLabel("2026-12-09")).toBe("Wed, Dec 9");
    expect(isDate("2026-02-30")).toBe(false);
    expect(isDate("2026-12-9")).toBe(false);
    expect(isDate("2026-12-09")).toBe(true);
  });
});
