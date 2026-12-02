// Forwards an accepted request to the app with the gate header; no cookies either way.

const PASSED = ["accept", "if-none-match", "user-agent"];

export async function forward(request: Request, url: URL, origin: string, gate: string, ip: string): Promise<Response> {
  const headers = new Headers();
  for (const name of PASSED) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set("x-share-gate", gate);
  headers.set("x-forwarded-for", ip);

  // Static files never carry a query; the page's own `?` is the only one passed on.
  const query = url.pathname.startsWith("/s/") ? url.search : "";
  let res: Response;
  try {
    res = await fetch(origin + url.pathname + query, { method: request.method, headers, redirect: "manual" });
  } catch {
    // The app is unreachable (DNS, TLS, down): a plain 502 instead of Cloudflare's error page.
    return new Response(null, { status: 502 });
  }
  const out = new Response(res.body, res);
  out.headers.delete("set-cookie");
  return out;
}
