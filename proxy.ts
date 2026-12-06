// Content-Security-Policy with a fresh nonce per request (0.8.4c S1; Next's CSP guide). Next reads the nonce from the
// request's CSP header and puts it on its own scripts; the root layout passes it to next-themes. Not a guard.
import { NextResponse, type NextRequest } from "next/server";

// app/global-error.tsx's APPLY_THEME: rendered without the layout, so no nonce. Recompute if APPLY_THEME changes (e2e reports a CSP violation).
export const THEME_SCRIPT_HASH = "'sha256-chHme0eLUtzD7WDfzZ+0B80itzT9TvhkiV0sA5dmeSY='";
const host = process.env.NEXT_PUBLIC_REALTIME_HOST ?? "";
const REALTIME = host ? `${/^(localhost|127\.0\.0\.1)/.test(host) ? "ws" : "wss"}://${host}` : "";
const SCHEDULE = process.env.SCHEDULE_APP_URL ? new URL(process.env.SCHEDULE_APP_URL).origin : "";
const HEADER = "Content-Security-Policy";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${THEME_SCRIPT_HASH}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self' ${REALTIME}`.trim(),
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${SCHEDULE}`.trim(),
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  // The path the person asked for, so a guard that sends them to /agree can bring them back (lib/current-member.ts). Set here, never read from the client.
  requestHeaders.set("x-path", request.nextUrl.pathname + request.nextUrl.search);
  requestHeaders.set(HEADER, csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(HEADER, csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Not API routes, static files, or the image routes (they set their own `CSP: sandbox`).
      source: "/((?!api/|_next/static|_next/image|favicon.ico|s/[^/]+/images/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
