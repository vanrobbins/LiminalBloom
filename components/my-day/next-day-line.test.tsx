import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));

import { NextDayLine } from "./next-day-line";

describe("NextDayLine", () => {
  it("keeps the start time on one line so AM or PM never wraps alone", () => {
    render(<NextDayLine next={{ day: "2026-12-09", startsAt: 540 } as never} today="2026-12-05" />);
    expect(screen.getByText("9:00 AM")).toHaveClass("whitespace-nowrap");
    expect(screen.getByText(/Your next day is/)).toHaveTextContent("starting at 9:00 AM.");
  });
});
