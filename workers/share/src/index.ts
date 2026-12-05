// The share Worker entry (spec 0.7.6 print-share section 5). Checks run in order before any
// work: method, path shape, limits. Only share paths and the page's own static files are ever forwarded to the app.

import { forward } from "./forward";
import { ipKey } from "./ip";
import { classify } from "./path";

export type ShareEnv = {
  PAGE_LIMIT: RateLimit;
  IMAGE_LIMIT: RateLimit;
  LINK_LIMIT: RateLimit;
  STATIC_LIMIT: RateLimit;
  LINK_IMAGE_LIMIT: RateLimit;
  ORIGIN: string;
  SHARE_GATE_SECRET?: string;
};

const retry = { "Retry-After": "60" };
const tooManyPage = () =>
  new Response(
    '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Too many requests</title><p>Too many requests. Wait a minute, then try again.</p>',
    {
      status: 429,
      headers: {
        ...retry,
        "Content-Type": "text/html; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
        "X-Frame-Options": "DENY",
      },
    },
  );
const tooManyImage = () => new Response(null, { status: 429, headers: retry });

export default {
  async fetch(request: Request, env: ShareEnv): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const url = new URL(request.url);
    const target = classify(url.pathname);
    if (!target) return new Response(null, { status: 404 });

    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const key = ipKey(ip);
    if (target.kind === "page") {
      if (!(await env.PAGE_LIMIT.limit({ key })).success) return tooManyPage();
      if (!(await env.LINK_LIMIT.limit({ key: target.secret })).success) return tooManyPage();
    } else if (target.kind === "image") {
      if (!(await env.IMAGE_LIMIT.limit({ key })).success) return tooManyImage();
      if (!(await env.LINK_IMAGE_LIMIT.limit({ key: target.secret })).success) return tooManyImage();
    } else if (!(await env.STATIC_LIMIT.limit({ key })).success) {
      return tooManyImage();
    }

    // Fail closed: without the secret the app would refuse every request anyway.
    if (!env.SHARE_GATE_SECRET) return new Response(null, { status: 503 });
    return forward(request, url, env.ORIGIN, env.SHARE_GATE_SECRET, ip);
  },
} satisfies ExportedHandler<ShareEnv>;
