import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/current-member", () => ({ getCurrentMember: async () => ({ kind: "unconfirmed", user: { email: "a@example.com" } }) }));
vi.mock("@/components/auth/sign-out-link", () => ({ SignOutQuiet: () => null }));
vi.mock("@/components/auth/send-link-button", () => ({ SendLinkButton: () => null }));

import { SendLinkButton } from "@/components/auth/send-link-button";

import VerifyEmailPage from "./page";

type Node = { type?: unknown; props?: { children?: unknown; next?: unknown } };

function findButton(node: unknown): Node | null {
  if (!node || typeof node !== "object") return null;
  const n = node as Node;
  if (n.type === SendLinkButton) return n;
  const kids = n.props?.children;
  for (const kid of Array.isArray(kids) ? kids : [kids]) {
    const hit = findButton(kid);
    if (hit) return hit;
  }
  return null;
}

async function nextFor(next: string | undefined) {
  const tree = await VerifyEmailPage({ searchParams: Promise.resolve(next === undefined ? {} : { next }) });
  return findButton(tree)?.props?.next;
}

afterEach(() => vi.unstubAllEnvs());

describe("/verify-email next", () => {
  it("passes the schedule app's address through", async () => {
    vi.stubEnv("SCHEDULE_APP_URL", "https://schedule.example.com");
    expect(await nextFor("https://schedule.example.com/s/abc")).toBe("https://schedule.example.com/s/abc");
  });

  it("drops a foreign address and a missing one", async () => {
    vi.stubEnv("SCHEDULE_APP_URL", "https://schedule.example.com");
    expect(await nextFor("https://evil.example.net/s/abc")).toBeNull();
    expect(await nextFor(undefined)).toBeNull();
  });
});
