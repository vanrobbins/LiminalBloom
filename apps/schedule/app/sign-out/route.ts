// Sign out of the shared session. A route handler, not a server action: the sign-out cookies carry the same
// name with and without `Domain=`, and Next's cookie jar and Better Auth's header parser both key by name, so
// a server action would keep only one of them. Every Set-Cookie is forwarded to the browser as its own header.
// A request from another site is refused (a forged form must not sign someone out), and whatever Liminal Bloom
// answers, the session cookies are expired here too, so the person never looks signed in after pressing Sign out.

import { getAuth, getServices, liminalBloomUrl } from "@/lib/auth";

const COOKIE_NAMES = ["better-auth.session_token", "__Secure-better-auth.session_token", "better-auth.session_data", "__Secure-better-auth.session_data", "better-auth.dont_remember", "__Secure-better-auth.dont_remember"];

/** The browser says where the request came from: this site, or no site (typed, bookmarked), or the Origin is ours. */
function sameSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

/** Expiries for every session cookie, host-only and (when the app shares a cookie domain) with Domain=. */
function localExpiries(domain: string | undefined): string[] {
  return COOKIE_NAMES.flatMap((name) => {
    const secure = name.startsWith("__Secure-") ? "; Secure" : "";
    const expire = (scope: string) => `${name}=; Max-Age=0; Path=/${scope}${secure}; HttpOnly; SameSite=Lax`;
    return domain ? [expire(""), expire(`; Domain=${domain}`)] : [expire("")];
  });
}

export async function POST(request: Request) {
  if (!sameSite(request)) return new Response("Forbidden", { status: 403 });
  const base = liminalBloomUrl();
  // Liminal Bloom's auth handler runs the sign-out and its after-hook (the host-only twins), exactly as in
  // Liminal Bloom. Only the cookie and origin headers go across: the form's body is not needed.
  const forwarded = new Headers();
  const cookie = request.headers.get("cookie");
  if (cookie) forwarded.set("cookie", cookie);
  forwarded.set("origin", new URL(request.url).origin);
  let setCookies: string[] = [];
  let upstreamOk = false;
  try {
    const upstream = await getAuth().handler(new Request(new URL("/api/auth/sign-out", base), { method: "POST", headers: forwarded }));
    upstreamOk = upstream.ok;
    setCookies = upstream.headers.getSetCookie();
  } catch {
    // Liminal Bloom unreachable: fall through to the local expiry below.
  }

  // The session row stays valid when Liminal Bloom refused (a 403 here usually means SCHEDULE_APP_URL is missing on this project).
  if (!upstreamOk) console.error("schedule-app sign-out: Liminal Bloom did not end the session; only this app's cookies were cleared");

  const response = new Response(null, { status: 303, headers: { Location: new URL("/sign-in", base).toString() } });
  for (const setCookie of setCookies) response.headers.append("Set-Cookie", setCookie);
  if (!upstreamOk) for (const setCookie of localExpiries(getServices().cookieDomain)) response.headers.append("Set-Cookie", setCookie);
  return response;
}
