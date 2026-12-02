import { describe, expect, it } from "vitest";

import { commonZone, currentWeek, isValidWeek, lastFullWeek, weekChoices, weekLabel, weekStartLabel, weekStartOf } from "./week";

describe("weeks", () => {
  it("starts on Monday", () => {
    expect(weekStartOf("2026-12-01")).toBe("2026-11-30"); // a Tuesday
    expect(weekStartOf("2026-11-30")).toBe("2026-11-30");
    expect(weekStartOf("2026-12-06")).toBe("2026-11-30"); // Sunday belongs to the week before it
  });
  it("uses the store's time zone for today", () => {
    const now = new Date("2026-12-07T03:00:00Z"); // Sunday evening in LA, Monday in UTC
    expect(currentWeek("America/Los_Angeles", now)).toBe("2026-11-30");
    expect(currentWeek("UTC", now)).toBe("2026-12-07");
    expect(lastFullWeek("America/Los_Angeles", now)).toBe("2026-11-23");
  });
  it("accepts real past Mondays and refuses other days and future weeks", () => {
    const now = new Date("2026-12-02T18:00:00Z");
    const zone = "America/Los_Angeles";
    expect(isValidWeek("2026-11-23", zone, now)).toBe(true);
    expect(isValidWeek("2026-11-30", zone, now)).toBe(true);
    expect(isValidWeek("2026-12-07", zone, now)).toBe(false);
    expect(isValidWeek("2026-11-24", zone, now)).toBe(false);
    expect(isValidWeek("2026-02-30", zone, now)).toBe(false);
    expect(isValidWeek("nope", zone, now)).toBe(false);
  });
  it("lists choices newest first from the last full week", () => {
    const list = weekChoices("UTC", new Date("2026-12-02T12:00:00Z"), 3);
    expect(list).toEqual(["2026-11-23", "2026-11-16", "2026-11-09"]);
  });
  it("labels a week, across a month too", () => {
    expect(weekLabel("2026-11-16")).toBe("Nov 16–22");
    expect(weekLabel("2026-11-30")).toBe("Nov 30–Dec 6");
  });

  it("names the most common zone of the rows, the default with none", () => {
    expect(commonZone(["America/Chicago", "America/New_York", "America/Chicago"])).toBe("America/Chicago");
    expect(commonZone([])).toBe("America/Los_Angeles");
  });
});

describe("weekStartLabel", () => {
  it("is the Monday's month and day", () => {
    expect(weekStartLabel("2026-11-23")).toBe("Nov 23");
    expect(weekStartLabel("2026-11-30")).toBe("Nov 30");
  });
});
