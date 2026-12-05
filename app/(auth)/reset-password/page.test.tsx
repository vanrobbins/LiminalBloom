import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }) }));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/auth-client", () => ({ resetPassword: vi.fn() }));

import ResetPasswordPage from "./page";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("/reset-password page", () => {
  it("is not found while mail is off", async () => {
    vi.stubEnv("E2E", "");
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(ResetPasswordPage({ searchParams: Promise.resolve({ token: "t" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
