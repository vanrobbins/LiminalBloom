import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ set: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("./invitations-actions", () => ({ setInAppInvitationsAction: mocks.set }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

import { InvitationsSwitch } from "./invitations-switch";

describe("InvitationsSwitch", () => {
  it("is described by its help text", () => {
    render(<InvitationsSwitch initiallyOn />);
    const help = screen.getByText("Off: invitations reach you only by a link someone sends you.");
    expect(screen.getByRole("switch")).toHaveAccessibleDescription(help.textContent ?? "");
  });

  it("is disabled while a save is in flight, so a second flip cannot race the first", async () => {
    let finish: (v: { status: "saved" }) => void = () => {};
    mocks.set.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<InvitationsSwitch initiallyOn />);
    await user.click(screen.getByRole("switch"));
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(mocks.set).toHaveBeenCalledTimes(1);
    finish({ status: "saved" });
    await waitFor(() => expect(screen.getByRole("switch")).toBeEnabled());
  });
});
