import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ reset: vi.fn(), push: vi.fn() }));

vi.mock("@/lib/auth-client", () => ({ resetPassword: mocks.reset }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: vi.fn() }) }));

import { ResetPasswordForm } from "./form";

async function fill(password: string, confirm: string) {
  const user = userEvent.setup();
  render(<ResetPasswordForm token="tok-123" />);
  await user.type(screen.getByLabelText("New password"), password);
  await user.type(screen.getByLabelText("Confirm password"), confirm);
  await user.click(screen.getByRole("button", { name: "Save password" }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ResetPasswordForm", () => {
  it("sends the new password with the token and goes to sign-in with the reset notice", async () => {
    mocks.reset.mockResolvedValue({ data: { status: true } });
    await fill("correct-horse", "correct-horse");
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/sign-in?reset=1"));
    expect(mocks.reset).toHaveBeenCalledWith({ newPassword: "correct-horse", token: "tok-123" });
  });

  it("mismatched passwords say so and send nothing", async () => {
    await fill("correct-horse", "correct-hors3");
    expect(await screen.findByText("Passwords don't match.")).toBeInTheDocument();
    expect(mocks.reset).not.toHaveBeenCalled();
  });

  it("a password under the minimum is refused before sending", async () => {
    await fill("short", "short");
    expect(await screen.findByRole("alert")).toHaveTextContent("Use at least 8 characters.");
    expect(mocks.reset).not.toHaveBeenCalled();
  });

  it("an invalid or used token shows the expired line with a way to ask again", async () => {
    mocks.reset.mockResolvedValue({ error: { status: 400, code: "INVALID_TOKEN" } });
    await fill("correct-horse", "correct-horse");
    expect(await screen.findByText("That link is invalid or has expired. Ask for a new one.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Reset your password" })).toHaveAttribute("href", "/forgot-password");
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("no token in the link shows the expired line without the form", () => {
    render(<ResetPasswordForm token={null} />);
    expect(screen.getByText("That link is invalid or has expired. Ask for a new one.")).toBeInTheDocument();
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("an error in the link (Better Auth's callback) shows the expired line", () => {
    render(<ResetPasswordForm token="tok-123" linkError />);
    expect(screen.getByText("That link is invalid or has expired. Ask for a new one.")).toBeInTheDocument();
  });
});
