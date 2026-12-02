// The only paths the share host can reach: /s/<43 base64url>, /s/<43>/images/<uuid>, the page's own
// static files under /_next/static/ (CSS, JS, fonts), and /favicon.ico. Nothing else reaches the app.

const PAGE = /^\/s\/([A-Za-z0-9_-]{43})$/;
const IMAGE = /^\/s\/([A-Za-z0-9_-]{43})\/images\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
// Segments of letters, digits, `.`, `_`, `~`, `-` only: no `%` (so no encoded dots or slashes), no empty segment.
const STATIC = /^\/_next\/static\/[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/;

export type Target =
  | { kind: "page" | "image"; secret: string }
  | { kind: "static"; secret?: undefined };

export function classify(pathname: string): Target | null {
  const page = PAGE.exec(pathname);
  if (page) return { kind: "page", secret: page[1] };
  const image = IMAGE.exec(pathname);
  if (image) return { kind: "image", secret: image[1] };
  if (pathname === "/favicon.ico") return { kind: "static" };
  if (STATIC.test(pathname) && !pathname.split("/").some((s) => s === "." || s === "..")) return { kind: "static" };
  return null;
}
