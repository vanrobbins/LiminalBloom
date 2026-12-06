import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ email: vi.fn(), send: vi.fn(), push: vi.fn(), refresh: vi.fn() }));

vi.mock("@/lib/auth-client", () => ({ signUp: { email: mocks.email } }));
vi.mock("@/app/(auth)/verify-email/actions", () => ({ sendConfirmLink: mocks.send }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";

import { SignUpForm } from "./form";

async function submit(next: string | null = null) {
  const user = userEvent.setup();
  render(<SignUpForm next={next} />);
  await user.type(screen.getByLabelText("Name"), "Van");
  await user.type(screen.getByLabelText("Work email"), "van@example.com");
  await user.type(screen.getByLabelText("Password", { exact: true }), "correct-horse");
  await user.click(screen.getByRole("checkbox", { name: /16 or older/ }));
  await user.click(screen.getByRole("button", { name: "Create account" }));
}

beforeEach(() => vi.clearAllMocks());

describe("SignUpForm", () => {
  it("with confirmation on (token null) shows check your email, not Home, and can send the link again", async () => {
    mocks.email.mockResolvedValue({ data: { token: null, user: {} }, error: null });
    mocks.send.mockResolvedValue({ status: "sent" });
    await submit();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.getByText("van@example.com")).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole("button", { name: "Send the link again" }));
    expect(mocks.send).toHaveBeenCalledWith("van@example.com", undefined);
    expect(await screen.findByText("Sent. Check your email.")).toBeInTheDocument();
  });

  it("with a session token (outbox, off) goes on as before", async () => {
    mocks.email.mockResolvedValue({ data: { token: "t", user: {} }, error: null });
    await submit();
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/home"));
  });

  it("stays on Creating account… while the next page loads", async () => {
    mocks.email.mockResolvedValue({ error: null });
    await submit();
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/home"));
    expect(mocks.refresh).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Creating account…/ })).toBeDisabled();
  });

  it("signs up for the browser session only (rememberMe false), like sign-in's default", async () => {
    mocks.email.mockResolvedValue({ error: null });
    await submit();
    expect(mocks.email).toHaveBeenCalledWith({ name: "Van", email: "van@example.com", password: "correct-horse", rememberMe: false, acceptTerms: TERMS_VERSION });
  });

  it("a rejected sign-up clears the button and shows the server's message", async () => {
    mocks.email.mockResolvedValue({ error: { message: "User already exists" } });
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("User already exists");
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("an empty error message falls back to a generic one and does not navigate", async () => {
    mocks.email.mockResolvedValue({ error: { message: "" } });
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not create the account.");
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("a request that throws (offline) clears the button and names the connection", async () => {
    mocks.email.mockRejectedValue(new TypeError("Failed to fetch"));
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't reach the server. Check the connection and try again.");
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
  });

  it("returns to the page it was sent from (an invitation) after creating the account", async () => {
    mocks.email.mockResolvedValue({ error: null });
    await submit("/invite/abc123");
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/invite/abc123"));
  });

  it("ignores a return path that leaves the site", async () => {
    mocks.email.mockResolvedValue({ error: null });
    await submit("https://evil.example");
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/home"));
  });

  it("keeps the return path on the link to sign in", () => {
    render(<SignUpForm next="/invite/abc123" />);
    expect(screen.getByRole("link", { name: "Already have an account? Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Finvite%2Fabc123");
  });
});

describe("SignUpForm terms box", () => {
  it("starts unticked, names the age and links Terms and Privacy Policy in a new tab", () => {
    render(<SignUpForm next={null} />);
    expect(screen.getByRole("checkbox", { name: /I'm 16 or older and I agree to the Terms and the Privacy Policy/ })).not.toBeChecked();
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
  });

  it("blocks the submit with the box unticked, says so under it and sends nothing", async () => {
    const user = userEvent.setup();
    render(<SignUpForm next={null} />);
    await user.type(screen.getByLabelText("Name"), "Van");
    await user.type(screen.getByLabelText("Work email"), "van@example.com");
    await user.type(screen.getByLabelText("Password", { exact: true }), "correct-horse");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Tick the box to create an account.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /16 or older/ })).toHaveFocus();
    expect(mocks.email).not.toHaveBeenCalled();
  });
});

describe("SignUpForm validation", () => {
  it("an empty submit puts a message under each bad field, focuses the first, and sends nothing", async () => {
    const user = userEvent.setup();
    render(<SignUpForm next={null} />);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Enter your name.")).toBeInTheDocument();
    expect(screen.getByText("Enter an email like name@store.com")).toBeInTheDocument();
    expect(screen.getByText("Use at least 8 characters.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Name")).toHaveFocus();
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it("keeps what was typed when a field is refused", async () => {
    const user = userEvent.setup();
    render(<SignUpForm next={null} />);
    await user.type(screen.getByLabelText("Name"), "Van");
    await user.type(screen.getByLabelText("Work email"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Van");
    expect(screen.getByLabelText("Work email")).toHaveValue("not-an-email");
    expect(screen.getByLabelText("Work email")).toHaveFocus();
    expect(screen.queryByText("Enter your name.")).not.toBeInTheDocument();
  });
});

describe("SignUpForm with Turnstile on", () => {
  const turnstile = { render: vi.fn((..._args: unknown[]) => "widget-1"), reset: vi.fn(), remove: vi.fn() };

  async function fillAndSubmit() {
    const user = userEvent.setup();
    render(<SignUpForm next={null} turnstileSiteKey="site-key" />);
    await user.type(screen.getByLabelText("Name"), "Van");
    await user.type(screen.getByLabelText("Work email"), "van@example.com");
    await user.type(screen.getByLabelText("Password", { exact: true }), "correct-horse");
    await user.click(screen.getByRole("checkbox", { name: /16 or older/ }));
    return user;
  }

  beforeEach(() => {
    (window as unknown as { turnstile: typeof turnstile }).turnstile = turnstile;
  });

  afterEach(() => {
    delete (window as unknown as { turnstile?: unknown }).turnstile;
  });

  it("sends the widget token in the x-captcha-response header", async () => {
    const user = await fillAndSubmit();
    const options = turnstile.render.mock.calls[0][1] as unknown as { callback: (t: string) => void; action: string };
    expect(options.action).toBe("sign-up");
    act(() => options.callback("tok-1"));
    mocks.email.mockResolvedValue({ error: null });
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/home"));
    expect(mocks.email).toHaveBeenCalledWith(
      { name: "Van", email: "van@example.com", password: "correct-horse", rememberMe: false, acceptTerms: TERMS_VERSION },
      { headers: { "x-captcha-response": "tok-1" } },
    );
  });

  it("a refused check says so and resets the widget for the next try", async () => {
    const user = await fillAndSubmit();
    const options = turnstile.render.mock.calls[0][1] as unknown as { callback: (t: string) => void };
    act(() => options.callback("tok-1"));
    mocks.email.mockResolvedValue({ error: { code: "VERIFICATION_FAILED", message: "Verification failed" } });
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't check you're a person. Try again.");
    expect(turnstile.reset).toHaveBeenCalledWith("widget-1");
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
  });
});
