import { describe, expect, it } from "vitest";

import { mismatchOf, onHandText, stockLine } from "./stock-text";

const stock = (quantity: number | null, sold: number | null = null, arrivedToday = 0) => ({ quantity, sold, arrivedToday });

describe("stock text", () => {
  it("reads No log yet until a log has set the number", () => {
    expect(stockLine(undefined)).toBe("No log yet");
    expect(stockLine(stock(null))).toBe("No log yet");
    expect(onHandText(stock(null))).toBeNull();
  });

  it("reads on hand, sold, arrivals and sizes", () => {
    expect(stockLine(stock(6, 4))).toBe("6 on hand · sold 4 last week");
    expect(stockLine(stock(18, null, 12))).toBe("18 on hand · 12 arrived today");
    expect(stockLine(stock(1200), [{ label: "30", quantity: 4 }, { label: "32", quantity: null }])).toBe("1,200 on hand · 30: 4");
    expect(onHandText(stock(0))).toBe("0 on hand");
  });

  it("hints only when the number and the status disagree", () => {
    expect(mismatchOf(stock(0), "in_stock")?.fix).toEqual({ label: "Mark sold out", status: "sold_out" });
    expect(mismatchOf(stock(3), "sold_out")?.fix).toEqual({ label: "Back in stock", status: "in_stock" });
    expect(mismatchOf(stock(3), "in_stock")).toBeNull();
    expect(mismatchOf(stock(0), "sold_out")).toBeNull();
    expect(mismatchOf(stock(null), "in_stock")).toBeNull();
    expect(mismatchOf(undefined, "sold_out")).toBeNull();
  });
});
