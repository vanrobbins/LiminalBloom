import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ accept: vi.fn(), decline: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/invite/[id]/actions", () => ({ acceptInvitationAction: mocks.accept, declineInvitationAction: mocks.decline }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }) }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

import type { InvitationForMe } from "@/lib/invitations/for-me";

import { ForMeList } from "./for-me-list";

const row = (n: number, over: Partial<InvitationForMe> = {}): InvitationForMe => ({ id: `i${n}`, kind: "store", placeName: `Store ${n}`, roleName: "Associate", inviterName: "Ana", expiresAt: "2026-11-20T18:00:00.000Z", ...over });

beforeEach(() => vi.clearAllMocks());

describe("ForMeList", () => {
  it("shows place, role, inviter and expiry, leaving out 'from' when there is no inviter", () => {
    render(<ForMeList invitations={[row(1), row(2, { inviterName: null })]} />);
    expect(screen.getByText("Store 1")).toBeInTheDocument();
    const [first, second] = screen.getAllByText(/Associate/);
    expect(first).toHaveTextContent(/^Associate · from Ana · Expires /);
    expect(second).not.toHaveTextContent("from");
    expect(second).toHaveTextContent(/^Associate · Expires /);
  });

  it("Accept sends the id, says Joined in a live region and opens Home", async () => {
    mocks.accept.mockResolvedValue({ status: "accepted", storeName: "Store 1", roleName: "Associate" });
    const user = userEvent.setup();
    render(<ForMeList invitations={[row(1)]} />);
    await user.click(screen.getByRole("button", { name: "Accept Store 1" }));
    expect(mocks.accept).toHaveBeenCalledWith("i1");
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/home"));
    expect(mocks.refresh).toHaveBeenCalled();
    expect(screen.getByText("Joined Store 1")).toBeInTheDocument();
  });

  it("words a refused Accept under the row", async () => {
    mocks.accept.mockResolvedValue({ status: "full" });
    const user = userEvent.setup();
    render(<ForMeList invitations={[row(1)]} />);
    await user.click(screen.getByRole("button", { name: "Accept Store 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Store 1 has 100 people");
  });

  it("Decline confirms, sends the id, then the row goes and Declined is said", async () => {
    mocks.decline.mockResolvedValue({ status: "declined", placeName: "Store 1" });
    const user = userEvent.setup();
    render(<ForMeList invitations={[row(1), row(2)]} />);
    await user.click(screen.getByRole("button", { name: "Decline Store 1" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Decline" }));
    expect(mocks.decline).toHaveBeenCalledWith("i1");
    await waitFor(() => expect(screen.queryByText("Store 1")).toBeNull());
    expect(screen.getByText("Declined")).toBeInTheDocument();
    expect(screen.getByText("Store 2")).toBeInTheDocument();
  });

  it("shows only the limit and a link for the rest", () => {
    render(<ForMeList invitations={[1, 2, 3, 4].map((n) => row(n))} limit={2} moreHref="/account#invitations" />);
    expect(screen.getAllByRole("button", { name: /^Accept / })).toHaveLength(2);
    expect(screen.getByRole("link", { name: "All invitations, 2 more" })).toHaveAttribute("href", "/account#invitations");
  });
});
