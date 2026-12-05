import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-client", () => ({ signIn: { email: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import SignInPage from "./page";

const show = async (q: Record<string, string>) => render(await SignInPage({ searchParams: Promise.resolve(q) }));

describe("sign-in page notices", () => {
  it("?confirmed=1 says confirmed", async () => {
    await show({ confirmed: "1" });
    expect(screen.getByRole("status")).toHaveTextContent("Your email is confirmed");
  });

  it("?confirmed=1 with an error hides the confirmed line and says the link expired", async () => {
    await show({ confirmed: "1", error: "INVALID_TOKEN" });
    expect(screen.getByRole("status")).toHaveTextContent("That link has expired");
    expect(screen.queryByText(/Your email is confirmed/)).toBeNull();
  });

  it("?reset=1 says the password changed; no params, no notice", async () => {
    await show({ reset: "1" });
    expect(screen.getByRole("status")).toHaveTextContent("Password changed. Sign in.");
  });

  it("?reset=1 with an error hides the reset line", async () => {
    await show({ reset: "1", error: "INVALID_TOKEN" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the Forgot password link only while mail is on", async () => {
    await show({});
    expect(screen.queryByRole("link", { name: "Forgot password?" })).toBeNull();
    vi.stubEnv("E2E", "1");
    await show({});
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
    vi.unstubAllEnvs();
  });

  it("shows no notice by default", async () => {
    await show({});
    expect(screen.queryByRole("status")).toBeNull();
  });
});
