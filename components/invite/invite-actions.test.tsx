import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ decline: vi.fn(), accept: vi.fn() }));
vi.mock("@/app/invite/[id]/actions", () => ({ declineInvitationAction: mocks.decline, acceptInvitationAction: mocks.accept }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }) }));

import { InviteActions } from "./invite-actions";

describe("InviteActions", () => {
  it("after a decline, Accept goes too and only the status line stays", async () => {
    mocks.decline.mockResolvedValue({ status: "declined", placeName: "Spring Street" });
    const user = userEvent.setup();
    render(<InviteActions invitationId="inv-1" placeName="Spring Street" />);
    expect(screen.getByRole("button", { name: "Accept invitation" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Decline" }));
    await user.click(screen.getByRole("button", { name: "Decline" }));
    expect(await screen.findByRole("status")).toHaveTextContent("You declined. Spring Street can invite you again.");
    expect(screen.queryByRole("button", { name: "Accept invitation" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  });
});
