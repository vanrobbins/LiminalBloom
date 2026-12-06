import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  services: { mail: "off" as "off" | "outbox" | "resend", scheduleOrigin: "http://localhost:3001" as string | undefined },
}));

const requestCookie = vi.hoisted(() => ({ value: "better-auth.session_token=abc" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: requestCookie.value }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/auth", () => ({
  getAuth: () => ({ api: { getSession: mocks.getSession } }),
  getServices: () => mocks.services,
  liminalBloomUrl: () => "http://localhost:3000",
}));

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";

import { requireUser } from "@/lib/session";

const user = { id: "u1", name: "Avery", email: "avery@example.com", emailVerified: true, termsVersion: TERMS_VERSION };

async function redirectOf(promise: Promise<unknown>): Promise<URL> {
  const error = await promise.then(
    () => {
      throw new Error("expected a redirect");
    },
    (e: Error) => e,
  );
  const match = /^NEXT_REDIRECT (.+)$/.exec(error.message);
  if (!match) throw error;
  return new URL(match[1]);
}

beforeEach(() => {
  mocks.getSession.mockReset();
  mocks.services = { mail: "off", scheduleOrigin: "http://localhost:3001" };
  requestCookie.value = "better-auth.session_token=abc";
});

describe("requireUser", () => {
  it("sends a signed-out visitor to Liminal Bloom sign-in with the exact schedule URL", async () => {
    mocks.getSession.mockResolvedValue(null);
    const url = await redirectOf(requireUser("/s/abc"));
    expect(url.origin + url.pathname).toBe("http://localhost:3000/sign-in");
    expect(url.searchParams.get("next")).toBe("http://localhost:3001/s/abc");
  });

  it("omits next when the schedule URL is unset (previews)", async () => {
    mocks.services = { mail: "off", scheduleOrigin: undefined };
    mocks.getSession.mockResolvedValue(null);
    const url = await redirectOf(requireUser("/"));
    expect(url.href).toBe("http://localhost:3000/sign-in");
  });

  it("sends an unconfirmed account to verify-email when mail is on", async () => {
    mocks.services = { mail: "resend", scheduleOrigin: "http://localhost:3001" };
    mocks.getSession.mockResolvedValue({ user: { ...user, emailVerified: false }, session: { id: "s1", userId: "u1" } });
    const url = await redirectOf(requireUser("/"));
    expect(url.origin + url.pathname).toBe("http://localhost:3000/verify-email");
    expect(url.searchParams.get("next")).toBe("http://localhost:3001/");
  });

  it("lets an unconfirmed account through while mail is off", async () => {
    mocks.getSession.mockResolvedValue({ user: { ...user, emailVerified: false }, session: { id: "s1", userId: "u1" } });
    const session = await requireUser("/");
    expect(session.user.email).toBe("avery@example.com");
  });

  it("looks up no session without a session cookie", async () => {
    requestCookie.value = "theme=dark";
    await expect(requireUser("/")).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("returns the session for a confirmed account", async () => {
    mocks.services = { mail: "resend", scheduleOrigin: "http://localhost:3001" };
    mocks.getSession.mockResolvedValue({ user, session: { id: "s1", userId: "u1" } });
    await expect(requireUser("/")).resolves.toMatchObject({ user: { id: "u1" } });
  });
});

describe("requireUser and the terms", () => {
  it("sends an account that has not agreed to the current terms to Liminal Bloom's /agree, with the schedule URL to return to", async () => {
    for (const termsVersion of [null, undefined, "2020-01-01"]) {
      mocks.getSession.mockResolvedValue({ user: { ...user, termsVersion }, session: { id: "s1", userId: "u1" } });
      const url = await redirectOf(requireUser("/s/abc"));
      expect(url.origin + url.pathname).toBe("http://localhost:3000/agree");
      expect(url.searchParams.get("next")).toBe("http://localhost:3001/s/abc");
    }
  });

  it("lets an account with a newer version through (no loop when only main is deployed)", async () => {
    mocks.getSession.mockResolvedValue({ user: { ...user, termsVersion: "2999-01-01" }, session: { id: "s1", userId: "u1" } });
    expect((await requireUser("/")).user.id).toBe("u1");
  });

  it("lets an account with the current version through", async () => {
    mocks.getSession.mockResolvedValue({ user, session: { id: "s1", userId: "u1" } });
    expect((await requireUser("/")).user.id).toBe("u1");
  });
});
