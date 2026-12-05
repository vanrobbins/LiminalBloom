import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DeleteDayDialog } from "./delete-day-dialog";
import { day, withHost } from "./test-schedule";

const open = (deleteDay: (input: unknown) => Promise<unknown>) =>
  render(<DeleteDayDialog day={day()} open onOpenChange={vi.fn()} onDeleted={vi.fn()} />, {
    wrapper: withHost({ saveDay: vi.fn(), createDay: vi.fn(), deleteDay: deleteDay as never, saveCategories: vi.fn() }),
  });

describe("DeleteDayDialog", () => {
  it("drops the task wording where the host has no tasks", () => {
    render(<DeleteDayDialog day={day()} open onOpenChange={vi.fn()} onDeleted={vi.fn()} />, { wrapper: withHost({}, false) });
    expect(screen.queryByText(/task/i)).not.toBeInTheDocument();
  });


  it("a limited delete says to wait, not that the role can't change the schedule", async () => {
    open(vi.fn().mockResolvedValue({ ok: false, reason: "limited" }));
    await userEvent.click(screen.getByRole("button", { name: /^Delete/ }));
    expect(await screen.findByText("Too many changes. Wait a minute and try again.")).toBeInTheDocument();
  });
});
