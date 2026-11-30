// The check server actions make, for the realtime route handlers (which get none): the host in the Origin header
// must be the app's own host, taken from x-forwarded-host, else host (Next's server actions guide, "CSRF check").
// Unlike an action, a request with no Origin is refused: both routes are only ever called by our own pages.

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const own = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host).split(",")[0].trim();
  try {
    return new URL(origin).host === own;
  } catch {
    return false;
  }
}
