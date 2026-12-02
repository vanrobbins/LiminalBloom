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

  const res = await fetch(origin + url.pathname + url.search, { method: request.method, headers, redirect: "manual" });
  const out = new Response(res.body, res);
  out.headers.delete("set-cookie");
  return out;
}
