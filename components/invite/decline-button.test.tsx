import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ decline: vi.fn(), toast: vi.fn() }));
vi.mock("@/app/invite/[id]/actions", () => ({ declineInvitationAction: mocks.decline }));
vi.mock("@/lib/toast", () => ({ toast: mocks.toast }));

import { DeclineButton } from "./decline-button";

beforeEach(() => vi.clearAllMocks());

async function open() {
  const user = userEvent.setup();
  render(<DeclineButton invitationId="inv-1" placeName="Spring Street" />);
  await user.click(screen.getByRole("button", { name: "Decline" }));
  return user;
}

describe("DeclineButton", () => {
  it("asks first, then declines the invitation it was given and says the place can invite again", async () => {
    mocks.decline.mockResolvedValue({ status: "declined", placeName: "Spring Street" });
    const user = await open();
    expect(screen.getByRole("dialog", { name: "Decline the invitation to Spring Street?" })).toHaveTextContent("They can invite you again.");
    expect(mocks.decline).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Decline" }));
    expect(mocks.decline).toHaveBeenCalledWith("inv-1");
    expect(await screen.findByRole("status")).toHaveTextContent("You declined. Spring Street can invite you again.");
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
    // The line takes focus (the button that had it is gone) and the live region is the same one that was there before.
    expect(screen.getByText("You declined. Spring Street can invite you again.", { selector: "p[tabindex]" })).toHaveFocus();
  });

  it("Keep closes without calling the server", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Keep" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.decline).not.toHaveBeenCalled();
  });

  it("words a refusal in the dialog and a lost connection as a toast", async () => {
    mocks.decline.mockResolvedValueOnce({ status: "expired" });
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Decline" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This invitation has expired.");
    mocks.decline.mockRejectedValueOnce(new Error("offline"));
    await user.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ tone: "error" })));
  });
});
