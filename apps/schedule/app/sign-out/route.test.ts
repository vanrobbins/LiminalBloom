import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ handler: vi.fn(), cookieDomain: { value: ".liminalbloom.app" as string | undefined } }));

vi.mock("@/lib/auth", () => ({
  getAuth: () => ({ handler: mocks.handler }),
  getServices: () => ({ cookieDomain: mocks.cookieDomain.value }),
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

beforeEach(() => {
  mocks.handler.mockReset();
  mocks.cookieDomain.value = ".liminalbloom.app";
});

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

  it("refuses a cross-site request with 403, before Liminal Bloom is called", async () => {
    for (const headers of [{ "sec-fetch-site": "cross-site" } as Record<string, string>, { "sec-fetch-site": "same-site" }, { origin: "https://evil.example" }, {}]) {
      const response = await POST(new Request("http://localhost:3001/sign-out", { method: "POST", headers: { cookie: "better-auth.session_token=abc", ...headers } }));
      expect(response.status).toBe(403);
    }
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it("accepts Sec-Fetch-Site same-origin or none", async () => {
    mocks.handler.mockResolvedValue(upstream(HOST_ONLY));
    for (const site of ["same-origin", "none"]) {
      const response = await POST(new Request("http://localhost:3001/sign-out", { method: "POST", headers: { "sec-fetch-site": site } }));
      expect(response.status).toBe(303);
    }
  });

  it("when Liminal Bloom's sign-out fails, still expires the session cookies here (host-only and Domain=) and redirects", async () => {
    for (const failing of [() => mocks.handler.mockResolvedValue(new Response("nope", { status: 500 })), () => mocks.handler.mockRejectedValue(new Error("down"))]) {
      failing();
      const response = await POST(postRequest());
      expect(response.status).toBe(303);
      const cookies = response.headers.getSetCookie();
      for (const name of ["better-auth.session_token", "__Secure-better-auth.session_token"]) {
        expect(cookies.some((c) => c.startsWith(`${name}=;`) && c.includes("Max-Age=0") && !c.includes("Domain="))).toBe(true);
        expect(cookies.some((c) => c.startsWith(`${name}=;`) && c.includes("Max-Age=0") && c.includes("Domain=.liminalbloom.app"))).toBe(true);
      }
    }
  });
});
