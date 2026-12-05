import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }) }));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/lib/auth-client", () => ({ requestPasswordReset: vi.fn() }));

import ForgotPasswordPage from "./page";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("/forgot-password page", () => {
  it("is not found while mail is off", async () => {
    vi.stubEnv("E2E", "");
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(ForgotPasswordPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.notFound).toHaveBeenCalled();
  });
});
