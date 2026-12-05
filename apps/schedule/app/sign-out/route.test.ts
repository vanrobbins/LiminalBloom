import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ handler: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  getAuth: () => ({ handler: mocks.handler }),
  liminalBloomUrl: () => "http://localhost:3000",
}));

import { POST } from "@/app/sign-out/route";

// What Liminal Bloom's sign-out answers: Better Auth expires the Domain= cookies, and createAuth's after-hook adds
// the host-only twins (same names, no Domain=). Both must reach the browser as separate Set-Cookie headers.
const WITH_DOMAIN = [
  "better-auth.session_token=; Max-Age=0; Path=/; Domain=.liminalbloom.app; HttpOnly; SameSite=Lax",
  "__Secure-better-auth.session_token=; Max-Age=0; Path=/; Domain=.liminalbloom.app; Secure; HttpOnly; SameSite=Lax",
  "better-auth.session_data=; Max-Age=0; Path=/; Domain=.liminalbloom.app; HttpOnly; SameSite=Lax",
];
const HOST_ONLY = [
  "better-auth.session_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax",
  "__Secure-better-auth.session_token=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax",
];

function upstream(setCookies: string[]) {
  const headers = new Headers();
  for (const c of setCookies) headers.append("Set-Cookie", c);
  return new Response(JSON.stringify({ success: true }), { status: 200, headers });
}

function postRequest() {
  return new Request("http://localhost:3001/sign-out", {
    method: "POST",
    headers: { cookie: "better-auth.session_token=abc", origin: "http://localhost:3001", "content-type": "application/x-www-form-urlencoded" },
    body: "",
  });
}

beforeEach(() => mocks.handler.mockReset());

describe("POST /sign-out", () => {
  it("expires the Domain= cookies and their host-only twins, then 303s to Liminal Bloom sign-in", async () => {
    mocks.handler.mockResolvedValue(upstream([...WITH_DOMAIN, ...HOST_ONLY]));
    const response = await POST(postRequest());
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost:3000/sign-in");
    const cookies = response.headers.getSetCookie();
    expect(cookies).toHaveLength(WITH_DOMAIN.length + HOST_ONLY.length);
    expect(cookies.filter((c) => c.includes("Domain=.liminalbloom.app"))).toHaveLength(WITH_DOMAIN.length);
    expect(cookies.filter((c) => !c.includes("Domain="))).toEqual(HOST_ONLY);
  });

  it("forwards plain expiries when no cookie domain is set", async () => {
    mocks.handler.mockResolvedValue(upstream(HOST_ONLY));
    const response = await POST(postRequest());
    expect(response.headers.getSetCookie()).toEqual(HOST_ONLY);
    expect(response.headers.getSetCookie().every((c) => c.includes("Max-Age=0"))).toBe(true);
  });

  it("sends only the cookie and origin to Liminal Bloom's handler", async () => {
    mocks.handler.mockResolvedValue(upstream(HOST_ONLY));
    await POST(postRequest());
    const sent: Request = mocks.handler.mock.calls[0][0];
    expect(sent.method).toBe("POST");
    expect(sent.url).toBe("http://localhost:3000/api/auth/sign-out");
    expect(sent.headers.get("cookie")).toBe("better-auth.session_token=abc");
    expect(sent.headers.get("origin")).toBe("http://localhost:3001");
    expect(sent.headers.get("content-type")).toBeNull();
  });
});
