// Per-IP rate limit on every request, before any token work (spec realtime-cloudflare 2.1).
// The binding counts per Cloudflare location and is approximate; it stops floods, not single
// extra requests. A store's staff can share one IP, so the limit (wrangler.jsonc) is generous.

export type LimitEnv = { LIMITER: RateLimit };

export const tooMany = () => new Response(null, { status: 429, headers: { "Retry-After": "60" } });

/** True when this client has used up its allowance for the current period. */
export async function overLimit(request: Request, env: LimitEnv): Promise<boolean> {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const { success } = await env.LIMITER.limit({ key: ip });
  return !success;
}
