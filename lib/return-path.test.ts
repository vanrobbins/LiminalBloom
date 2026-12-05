import { describe, expect, it } from "vitest";

import { authHref, safeReturnPath, safeReturnTarget } from "./return-path";

const SCHEDULE = "https://schedule.liminalbloom.app";

describe("safeReturnTarget", () => {
  it("keeps a path on this site as an internal target, with or without a schedule origin", () => {
    expect(safeReturnTarget("/invite/abc", SCHEDULE)).toEqual({ href: "/invite/abc", external: false });
    expect(safeReturnTarget("/products?q=x", null)).toEqual({ href: "/products?q=x", external: false });
  });

  it("allows the configured schedule origin, with a path, as an external target", () => {
    expect(safeReturnTarget(SCHEDULE, SCHEDULE)).toEqual({ href: SCHEDULE, external: true });
    expect(safeReturnTarget(`${SCHEDULE}/plans?day=2`, `${SCHEDULE}/`)).toEqual({ href: `${SCHEDULE}/plans?day=2`, external: true });
    expect(safeReturnTarget("http://localhost:3001/x", "http://localhost:3001")).toEqual({ href: "http://localhost:3001/x", external: true });
  });

  it("refuses every external target when no schedule origin is configured", () => {
    expect(safeReturnTarget(SCHEDULE, null)).toBeNull();
    expect(safeReturnTarget(SCHEDULE, undefined)).toBeNull();
    expect(safeReturnTarget(SCHEDULE, "not a url")).toBeNull();
  });

  it("refuses look-alike hosts, suffix matches, userinfo, protocol-relative, javascript and port mismatch", () => {
    const bad = [
      "https://schedule.liminalbloom.app.evil.com",
      "https://schedule.liminalbloom.app.evil.com/x",
      "https://schedule-liminalbloom.app",
      "https://evilschedule.liminalbloom.app",
      "https://schedule.liminalbloom.app@evil.com",
      "https://schedule.liminalbloom.app:8443",
      "http://schedule.liminalbloom.app",
      "//evil.example",
      "//schedule.liminalbloom.app",
      "javascript:alert(1)",
      "blob:https://schedule.liminalbloom.app/x",
      "https:\\\\schedule.liminalbloom.app\\@evil.com",
      "https://schedule.liminalbloom.app\\@evil.com",
      "https://schedule.liminalbloom.app/\u0000x",
    ];
    for (const value of bad) expect(safeReturnTarget(value, SCHEDULE)).toBeNull();
  });

  it("refuses a scheme-only origin for javascript: even if configured", () => {
    expect(safeReturnTarget("javascript:alert(1)", "javascript:alert(1)")).toBeNull();
  });
});

describe("safeReturnPath", () => {
  it("keeps a path on this site, with its query", () => {
    expect(safeReturnPath("/invite/abc123")).toBe("/invite/abc123");
    expect(safeReturnPath("/products?q=shirt&page=2")).toBe("/products?q=shirt&page=2");
  });

  it("refuses anything that could leave the site", () => {
    const bad = ["https://evil.example/x", "//evil.example", "/\\evil.example", "\\\\evil.example", "/\\/evil.example", "javascript:alert(1)", "evil.example", "http:evil.example"];
    for (const value of bad) expect(safeReturnPath(value)).toBeNull();
  });

  it("refuses control characters, spaces, empty, missing and oversized values", () => {
    for (const bad of ["/a\nb", "/a\tb", "/a b", "/a\u0000b", "", null, undefined, `/${"a".repeat(600)}`]) {
      expect(safeReturnPath(bad)).toBeNull();
    }
  });

  it("refuses the sign-in and sign-up pages, which would loop", () => {
    expect(safeReturnPath("/sign-in")).toBeNull();
    expect(safeReturnPath("/sign-up?next=/x")).toBeNull();
    expect(safeReturnPath("/sign-installer")).toBe("/sign-installer");
  });
});

describe("authHref", () => {
  it("adds the return path to a sign-in or sign-up link, encoded", () => {
    expect(authHref("/sign-up", "/invite/abc")).toBe("/sign-up?next=%2Finvite%2Fabc");
  });

  it("leaves the link bare when there is nothing safe to return to", () => {
    expect(authHref("/sign-in", null)).toBe("/sign-in");
    expect(authHref("/sign-in", "//evil.example")).toBe("/sign-in");
  });

  it("returns to the schedule origin only when it is configured", () => {
    expect(authHref("/sign-in", SCHEDULE, SCHEDULE)).toBe(`/sign-in?next=${encodeURIComponent(SCHEDULE)}`);
    expect(authHref("/sign-in", SCHEDULE, null)).toBe("/sign-in");
    expect(authHref("/sign-in", "https://schedule.liminalbloom.app.evil.com", SCHEDULE)).toBe("/sign-in");
  });
});
