import { describe, expect, it } from "vitest";

import { databaseError, isRestrictViolation } from "./errors";

describe("databaseError", () => {
  it("finds the code and constraint anywhere in the cause chain", () => {
    const driver = Object.assign(new Error("duplicate key"), { code: "23505", constraint: "products_style_unique" });
    const wrapped = new Error("Failed query", { cause: driver });
    expect(databaseError(wrapped)).toEqual({ code: "23505", constraint: "products_style_unique", message: "duplicate key" });
  });

  it("returns null for errors that did not come from the database", () => {
    expect(databaseError(new Error("network"))).toBeNull();
  });

  it("returns null for errors with unknown error codes", () => {
    const unknown = Object.assign(new Error("unknown error"), { code: "UNKNOWN_CODE" });
    expect(databaseError(unknown)).toBeNull();
  });

  it("recognizes common Postgres error codes", () => {
    const unique = Object.assign(new Error("duplicate key"), { code: "23505" });
    expect(databaseError(unique)).not.toBeNull();

    const checkViolation = Object.assign(new Error("check violation"), { code: "23514" });
    expect(databaseError(checkViolation)).not.toBeNull();

    const fk = Object.assign(new Error("foreign key"), { code: "23503" });
    expect(databaseError(fk)).not.toBeNull();
  });
});

describe("isRestrictViolation", () => {
  it("is true for a restrict (23001) or foreign key (23503) violation, even wrapped", () => {
    expect(isRestrictViolation(new Error("Failed query", { cause: Object.assign(new Error("restrict"), { code: "23001" }) }))).toBe(true);
    expect(isRestrictViolation(Object.assign(new Error("fk"), { code: "23503" }))).toBe(true);
  });

  it("is false for anything else", () => {
    expect(isRestrictViolation(Object.assign(new Error("dup"), { code: "23505" }))).toBe(false);
    expect(isRestrictViolation(new Error("network"))).toBe(false);
  });
});
