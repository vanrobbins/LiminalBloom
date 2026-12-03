import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { StagedBar } from "./staged-bar";

describe("StagedBar", () => {
  it("sits above the phone tab bar and keeps its count in tabular figures", () => {
    const { container } = render(<StagedBar count={2} problem={null} onDiscard={vi.fn()} onReview={vi.fn()} />);
    expect(container.firstElementChild).toHaveClass("max-md:bottom-[calc(3.5rem+1px)]");
    expect(screen.getByText("2 roles changed")).toHaveClass("tabular-nums");
  });
});
