import { describe, expect, it } from "vitest";

import { formatPrice, parsePrice, priceInputText } from "./price";

const cents = (raw: string) => {
  const result = parsePrice(raw);
  if (!result.ok) throw new Error(result.message);
  return result.cents;
};
const refusal = (raw: string) => {
  const result = parsePrice(raw);
  return result.ok ? null : result.message;
};
const FORMAT = "Enter a price like 48 or 48.50.";
const CAP = "Keep the price under $100,000.";

describe("parsePrice", () => {
  it("accepts every shape", () => {
    expect(cents("48")).toBe(4800);
    expect(cents("48.5")).toBe(4850);
    expect(cents("48.50")).toBe(4850);
    expect(cents("$48")).toBe(4800);
    expect(cents(" $ 48.50 ")).toBe(4850);
    expect(cents("1,299")).toBe(129900);
    expect(cents("$1,299.99")).toBe(129999);
    expect(cents("0.01")).toBe(1);
    expect(cents("99999.99")).toBe(9_999_999);
  });

  it("reads blank as no price", () => {
    expect(cents("")).toBeNull();
    expect(cents("   ")).toBeNull();
    expect(parsePrice(null)).toEqual({ ok: true, cents: null });
    expect(parsePrice(undefined)).toEqual({ ok: true, cents: null });
  });

  it("converts by string, so float-trap prices keep their cents", () => {
    expect(cents("0.29")).toBe(29);
    expect(cents("1.10")).toBe(110);
    expect(cents("4.35")).toBe(435);
    expect(cents("19.99")).toBe(1999);
  });

  it("refuses zero, letters, stray commas, signs and a third decimal", () => {
    for (const raw of ["0", "0.00", "$0", "abc", "48 dollars", "-5", "1,2,3", "12,34", "0,048", "000,048", "48.505", "4.", ".5", "1e3", "$$5"]) expect(refusal(raw), raw).toBe(FORMAT);
  });

  it("refuses anything over $99,999.99 with the cap message", () => {
    for (const raw of ["100000", "100,000", "100000.00", "99999999999999999999", "$1,000,000"]) expect(refusal(raw), raw).toBe(CAP);
  });
});

describe("formatPrice", () => {
  it("shows dollars with two decimals and commas", () => {
    expect(formatPrice(4800)).toBe("$48.00");
    expect(formatPrice(129900)).toBe("$1,299.00");
    expect(formatPrice(1)).toBe("$0.01");
    expect(formatPrice(9_999_999)).toBe("$99,999.99");
  });
});

describe("priceInputText", () => {
  it("gives the form its starting text", () => {
    expect(priceInputText(4850)).toBe("48.50");
    expect(priceInputText(null)).toBe("");
    expect(priceInputText(undefined)).toBe("");
    expect(parsePrice(priceInputText(129900))).toEqual({ ok: true, cents: 129900 });
  });
});
