import { describe, expect, it } from "vitest";

import { decrypt, encrypt, generateKey } from "@/lib/crypto";

import { planRow, summary } from "./rewrap-store-keys-run";

const FROM = generateKey();
const TO = generateKey();
const row = (wrappedKey: string, storeId = "s1") => ({ id: "r", storeId, wrappedKey });

describe("planRow", () => {
  it("rewraps a row the old key opens, keeping the raw key and the store binding", () => {
    const plan = planRow(row(encrypt("raw", FROM, "s1")), FROM, TO);
    expect(plan.kind).toBe("rewrap");
    if (plan.kind === "rewrap") {
      expect(decrypt(plan.wrappedKey, TO, "s1")).toBe("raw");
      expect(() => decrypt(plan.wrappedKey, TO, "s2")).toThrow();
    }
  });

  it("skips a row the new key already opens", () => {
    expect(planRow(row(encrypt("raw", TO, "s1")), FROM, TO)).toEqual({ kind: "skip" });
  });

  it("fails a row neither key opens, or one copied from another store", () => {
    expect(planRow(row(encrypt("raw", generateKey(), "s1")), FROM, TO)).toEqual({ kind: "fail" });
    expect(planRow(row(encrypt("raw", FROM, "other")), FROM, TO)).toEqual({ kind: "fail" });
    expect(planRow(row("not base64 at all"), FROM, TO)).toEqual({ kind: "fail" });
  });
});

it("prints counts only", () => {
  expect(summary({ rewrapped: 41, alreadyNew: 2, failed: 0 })).toBe("rewrapped 41, already new 2, failed 0");
});
