// Sign out of the shared session. A route handler, not a server action: the sign-out cookies carry the same
// name with and without `Domain=`, and Next's cookie jar and Better Auth's header parser both key by name, so
// a server action would keep only one of them. Every Set-Cookie is forwarded to the browser as its own header.

import { getAuth, liminalBloomUrl } from "@/lib/auth";

export async function POST(request: Request) {
  const base = liminalBloomUrl();
  // Liminal Bloom's auth handler runs the sign-out and its after-hook (the host-only twins), exactly as in
  // Liminal Bloom. Only the cookie and origin headers go across: the form's body is not needed.
  const forwarded = new Headers();
  const cookie = request.headers.get("cookie");
  if (cookie) forwarded.set("cookie", cookie);
  forwarded.set("origin", new URL(request.url).origin);
  const upstream = await getAuth().handler(new Request(new URL("/api/auth/sign-out", base), { method: "POST", headers: forwarded }));

  const response = new Response(null, { status: 303, headers: { Location: new URL("/sign-in", base).toString() } });
  for (const setCookie of upstream.headers.getSetCookie()) response.headers.append("Set-Cookie", setCookie);
  return response;
}
