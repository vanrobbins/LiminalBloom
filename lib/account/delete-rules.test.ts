import { describe, expect, it } from "vitest";

import { blockerLines, emailMatches, hasBlockers, NO_BLOCKERS } from "./delete-rules";

describe("emailMatches", () => {
  it("trims and ignores case", () => {
    expect(emailMatches("  Van@Example.COM ", "van@example.com")).toBe(true);
  });
  it("never matches empty or a non-string", () => {
    expect(emailMatches("", "")).toBe(false);
    expect(emailMatches("   ", "a@b.c")).toBe(false);
    expect(emailMatches(undefined, "a@b.c")).toBe(false);
    expect(emailMatches(5, "a@b.c")).toBe(false);
  });
  it("needs the whole address", () => {
    expect(emailMatches("van@example", "van@example.com")).toBe(false);
  });
});

describe("blockers", () => {
  it("none is no blocker and no words", () => {
    expect(hasBlockers(NO_BLOCKERS)).toBe(false);
    expect(blockerLines(NO_BLOCKERS)).toEqual([]);
  });
  it("each kind says what to do, with the names", () => {
    const lines = blockerLines({ owns: ["Acme"], onlyManager: ["Downtown", "Uptown"], onlyMember: ["Mall"], lastAdmin: true });
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("Acme");
    expect(lines[0]).toContain("Company page");
    expect(lines[1]).toContain("Downtown, Uptown");
    expect(lines[2]).toContain("Delete the store");
    expect(lines[3]).toContain("last Liminal Bloom admin");
  });
  it("the last admin alone counts", () => {
    expect(hasBlockers({ ...NO_BLOCKERS, lastAdmin: true })).toBe(true);
  });
});
