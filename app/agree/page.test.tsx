import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  current: { kind: "needs-terms", user: { id: "u", name: "Van", email: "v@example.com" } } as { kind: string; user?: unknown },
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/current-member", () => ({ getCurrentMember: async () => mocks.current }));
vi.mock("@/components/paused/sign-out-button", () => ({ SignOutButton: () => <button type="button">Sign out</button> }));
vi.mock("./actions", () => ({ agreeAction: async () => undefined }));
vi.mock("@/app/(app)/account/delete-actions", () => ({ deleteAccountAction: async () => ({ status: "deleted" }) }));
vi.mock("@/app/(app)/account/export-actions", () => ({ downloadMyDataAction: async () => ({ status: "refused", message: "no" }) }));
vi.mock("@/lib/two-factor/has-second-factor", () => ({ hasAuthenticatorApp: async () => false }));

import AgreePage from "./page";

const render_ = async (next?: string) => render(await AgreePage({ searchParams: Promise.resolve({ next }) }));

beforeEach(() => {
  mocks.current = { kind: "needs-terms", user: { id: "u", name: "Van", email: "v@example.com" } };
  vi.clearAllMocks();
});

describe("/agree", () => {
  it("offers the terms, Agree and continue, and Sign out", async () => {
    await render_("/products");
    expect(screen.getByRole("heading", { level: 1, name: "Agree to continue" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Terms" })[0]).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(screen.getByRole("button", { name: "Agree and continue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Don't agree?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete account" })).toBeInTheDocument();
    expect(document.querySelector('input[name="next"]')).toHaveValue("/products");
  });

  it("drops an unsafe next", async () => {
    await render_("https://evil.example/x");
    expect(document.querySelector('input[name="next"]')).toHaveValue("");
  });

  it("sends a signed-out visitor to sign-in, an unconfirmed one to verify-email, and someone who already agreed on", async () => {
    mocks.current = { kind: "signed-out" };
    await expect(render_()).rejects.toThrow("redirect:/sign-in");
    mocks.current = { kind: "unconfirmed" };
    await expect(render_()).rejects.toThrow("redirect:/verify-email");
    mocks.current = { kind: "member" };
    await expect(render_("/products")).rejects.toThrow("redirect:/products");
    await expect(render_()).rejects.toThrow("redirect:/home");
  });
});
