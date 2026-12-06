import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AiWeekCard } from "./ai-week-card";

describe("AiWeekCard", () => {
  it("says the week's requests, who used it most, and links to the connection", () => {
    render(<AiWeekCard week={{ requests: 38, stopped: 0, top: { name: "Sam Lee", count: 21 } }} />);
    expect(screen.getByRole("heading", { name: "AI this week" })).toBeInTheDocument();
    expect(screen.getByText("38 requests this week")).toBeInTheDocument();
    expect(screen.getByText("Most: Sam Lee (21)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "AI connection" })).toHaveAttribute("href", "/store#ai");
  });
  it("adds the stopped tries only when there are some", () => {
    render(<AiWeekCard week={{ requests: 1, stopped: 3, top: null }} />);
    expect(screen.getByText("1 request this week · 3 stopped by the daily limit")).toBeInTheDocument();
    expect(screen.queryByText(/Most:/)).toBeNull();
  });
});
