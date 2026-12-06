import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AiUsage, tokenText } from "./ai-usage";

describe("tokenText", () => {
  it("writes thousands with k", () => {
    expect([0, 999, 1000, 12_400, 150_000].map(tokenText)).toEqual(["0", "999", "1k", "12.4k", "150k"]);
  });
});

describe("AiUsage", () => {
  const usage = { week: 1, month: 180, tokensMonth: 12_400, failedMonth: 0, cappedMonth: 3, cappedWeek: 1, people: [{ userId: "a", name: "Sam Lee", week: 1, month: 120, tokensMonth: 9000, share: 67 }, { userId: null, name: "Former person", week: 0, month: 60, tokensMonth: 3400, share: 33 }] };
  it("says the week and month, the stopped tries, and lists people with their share", () => {
    render(<AiUsage usage={usage} />);
    expect(screen.getByText("This week 1 request · This month 180 requests")).toBeInTheDocument();
    expect(screen.getByText("12.4k tokens this month")).toBeInTheDocument();
    expect(screen.getByText("3 tries stopped by the daily limit this month")).toBeInTheDocument();
    const row = screen.getByRole("row", { name: /Sam Lee/ });
    expect(within(row).getByText("67%")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Tokens this month" })).toBeInTheDocument();
  });
  it("leaves out the stopped line and the list when there are none", () => {
    render(<AiUsage usage={{ ...usage, cappedMonth: 0, people: [] }} />);
    expect(screen.queryByText(/stopped by the daily limit/)).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
