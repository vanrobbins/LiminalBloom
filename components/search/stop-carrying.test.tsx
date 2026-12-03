import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ stopCarryingPreview: vi.fn(), stopCarryingProduct: vi.fn() }));
vi.mock("@/app/(app)/products/carry-actions", () => actions);

import { StopCarrying } from "./stop-carrying";

beforeEach(() => vi.clearAllMocks());

describe("StopCarrying confirm", () => {
  it("has Cancel with focus beside the danger action, and Cancel sends nothing", async () => {
    const user = userEvent.setup();
    actions.stopCarryingPreview.mockResolvedValue({ status: "ok", planograms: 0, locations: 0, hasStock: false, assignedBy: null });
    render(<StopCarrying productId="p1" name="Jacket" onStopped={() => {}} />);
    await user.click(screen.getByRole("button", { name: "Stop carrying" }));
    const dialog = screen.getByRole("dialog");
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    expect(cancel).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Stop carrying" })).toBeInTheDocument();
    await user.click(cancel);
    expect(actions.stopCarryingProduct).not.toHaveBeenCalled();
  });
});
