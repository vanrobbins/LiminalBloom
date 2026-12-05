import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DayPicker } from "./day-picker";

describe("DayPicker", () => {
  it("wraps instead of scrolling and keeps 44 px buttons", () => {
    render(<DayPicker weekStart="2026-11-30" today="2026-12-04" selected="2026-12-04" scheduled={new Set()} onSelect={() => {}} />);
    expect(screen.getByRole("group", { name: "Day" })).toHaveClass("flex-wrap");
    for (const b of screen.getAllByRole("button")) expect(b).toHaveClass("min-h-11");
  });
});
