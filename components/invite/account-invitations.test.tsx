import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/account/invitations-switch", () => ({ InvitationsSwitch: () => null }));
vi.mock("@/components/invite/for-me-list", () => ({ ForMeList: () => null }));

import { AccountInvitations } from "./account-invitations";

describe("AccountInvitations", () => {
  it("heads its card at the same scale as the other Account cards", () => {
    render(<AccountInvitations rows={[]} on />);
    expect(screen.getByRole("heading", { level: 2, name: "Invitations" })).toHaveClass("text-lg", "font-semibold");
  });
});
