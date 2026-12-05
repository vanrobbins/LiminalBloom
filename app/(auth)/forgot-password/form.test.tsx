import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("@/lib/auth-client", () => ({ requestPasswordReset: mocks.request }));

import { ForgotPasswordForm } from "./form";

async function submit(email: string) {
  const user = userEvent.setup();
  render(<ForgotPasswordForm />);
  await user.type(screen.getByLabelText("Work email"), email);
  await user.click(screen.getByRole("button", { name: "Send reset link" }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ForgotPasswordForm", () => {
  it("asks for the reset with the reset page as the redirect", async () => {
    mocks.request.mockResolvedValue({ data: { status: true } });
    await submit("sam@store.com");
    await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(1));
    expect(mocks.request.mock.calls[0][0]).toEqual({ email: "sam@store.com", redirectTo: "/reset-password" });
  });

  it("says the same line for an address with an account and one without", async () => {
    mocks.request.mockResolvedValue({ data: { status: true } });
    await submit("nobody@store.com");
    expect(await screen.findByRole("status")).toHaveTextContent("If an account uses that email, a link is on its way.");
  });

  it("a refused request (429) says to wait, and does not claim a link was sent", async () => {
    mocks.request.mockResolvedValue({ error: { status: 429 } });
    await submit("sam@store.com");
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many tries. Wait a minute and try again.");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a network failure shows the connection line", async () => {
    mocks.request.mockRejectedValue(new Error("offline"));
    await submit("sam@store.com");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't reach the server");
  });

  it("does not send a request for something that is not an email", async () => {
    await submit("not-an-email");
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter an email like name@store.com");
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
