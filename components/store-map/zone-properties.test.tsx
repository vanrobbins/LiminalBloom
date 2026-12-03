import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { zone } from "@/lib/layout/test-layouts";

import { ZoneProperties } from "./zone-properties";

describe("ZoneProperties delete confirm", () => {
  it("opens with Cancel holding focus, so a stray Enter backs out", async () => {
    render(<ZoneProperties zone={zone()} fixtureCount={0} cornerSelected={false} dispatch={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Delete zone" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });
});
