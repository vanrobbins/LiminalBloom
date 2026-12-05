import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import worker, { type ShareEnv } from "../src/index";

const SECRET = "A".repeat(43);
const UUID = "123e4567-e89b-42d3-a456-426614174000";
const PAGE = `https://share.liminalbloom.app/s/${SECRET}`;
const IMAGE = `${PAGE}/images/${UUID}`;
const STATIC = "https://share.liminalbloom.app/_next/static/chunks/0abc-123._.js";

function limiter(ok = true) {
  const calls: string[] = [];
  return {
    calls,
    limit: vi.fn(async ({ key }: { key: string }) => {
      calls.push(key);
      return { success: ok };
    }),
  };
}
function makeEnv(over: Partial<Record<"page" | "image" | "link" | "stat" | "linkImage", boolean>> = {}, secret: string | null = "gate") {
  const page = limiter(over.page ?? true);
  const image = limiter(over.image ?? true);
  const link = limiter(over.link ?? true);
  const stat = limiter(over.stat ?? true);
  const linkImage = limiter(over.linkImage ?? true);
  const env = { PAGE_LIMIT: page, IMAGE_LIMIT: image, LINK_LIMIT: link, STATIC_LIMIT: stat, LINK_IMAGE_LIMIT: linkImage, ORIGIN: "https://liminalbloom.app", SHARE_GATE_SECRET: secret ?? undefined } as unknown as ShareEnv;
  return { env, page, image, link, stat, linkImage };
}
const run = (url: string, env: ShareEnv, init: RequestInit = {}) => worker.fetch(new Request(url, init), env);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => new Response("ok", { status: 200, headers: { "set-cookie": "a=b", "cache-control": "private, no-store" } }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("method", () => {
  it("allows GET and HEAD", async () => {
    const { env } = makeEnv();
    expect((await run(PAGE, env)).status).toBe(200);
    expect((await run(PAGE, env, { method: "HEAD" })).status).toBe(200);
  });
  it.each(["POST", "PUT", "DELETE", "PATCH", "OPTIONS"])("refuses %s with 405", async (method) => {
    const { env } = makeEnv();
    expect((await run(PAGE, env, { method })).status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("path", () => {
  it.each([
    "https://share.liminalbloom.app/",
    "https://share.liminalbloom.app/api/images/x",
    "https://share.liminalbloom.app/print/abc",
    `https://share.liminalbloom.app/s/${"A".repeat(42)}`,
    `https://share.liminalbloom.app/s/${"A".repeat(44)}`,
    `https://share.liminalbloom.app/s/${"A".repeat(42)}!`,
    `${PAGE}/`,
    `${PAGE}/images/not-a-uuid`,
    `${PAGE}/images/${UUID}/extra`,
    `${PAGE}/other`,
    `${PAGE}/../../api/x`,
    "https://share.liminalbloom.app/_next/static/",
    "https://share.liminalbloom.app/_next/static",
    "https://share.liminalbloom.app/_next/image?url=%2Fa.png&w=64&q=75",
    "https://share.liminalbloom.app/_next/data/x/index.json",
    "https://share.liminalbloom.app/_next/static/../../api/secret",
    "https://share.liminalbloom.app/_next/static/%2e%2e/%2e%2e/api/secret",
    "https://share.liminalbloom.app/_next/static/chunks%2f..%2fx.js",
    "https://share.liminalbloom.app/_next/static/chunks//x.js",
    "https://share.liminalbloom.app/_next/static/chunks/x.js/",
    "https://share.liminalbloom.app/_next/static/a b.js",
    "https://share.liminalbloom.app/favicon.ico/x",
    "https://share.liminalbloom.app/favicon.png",
  ])("404 without any call for %s", async (url) => {
    const { env, page, image, link } = makeEnv();
    expect((await run(url, env)).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(page.limit).not.toHaveBeenCalled();
    expect(image.limit).not.toHaveBeenCalled();
    expect(link.limit).not.toHaveBeenCalled();
  });
});

describe("statics", () => {
  it.each([
    "https://share.liminalbloom.app/_next/static/chunks/0abc-123._.js",
    "https://share.liminalbloom.app/_next/static/css/app.1a2b.css",
    "https://share.liminalbloom.app/_next/static/media/allo.8f3.p.woff2",
    "https://share.liminalbloom.app/_next/static/BUILD_ID/_buildManifest.js",
    "https://share.liminalbloom.app/favicon.ico",
  ])("forwards GET %s with the gate and no query", async (url) => {
    const { env } = makeEnv();
    const res = await run(url + "?dpl=x", env);
    expect(res.status).toBe(200);
    const [target, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(target).toBe(url.replace("https://share.liminalbloom.app", "https://liminalbloom.app"));
    expect((init.headers as Headers).get("x-share-gate")).toBe("gate");
  });
  it("forwards HEAD and passes the app's cache headers through", async () => {
    const { env } = makeEnv();
    fetchMock.mockResolvedValueOnce(new Response("js", { headers: { "cache-control": "public, max-age=31536000, immutable" } }));
    const res = await run(STATIC, env);
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    await run(STATIC, env, { method: "HEAD" });
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe("HEAD");
  });
  it("forwards the normalized path when dots are encoded (never an escape)", async () => {
    const { env } = makeEnv();
    await run("https://share.liminalbloom.app/_next/static/chunks/%2e%2e/x.js", env);
    expect(fetchMock.mock.calls[0][0]).toBe("https://liminalbloom.app/_next/static/x.js");
  });
  it("refuses POST on a static path", async () => {
    const { env } = makeEnv();
    expect((await run(STATIC, env, { method: "POST" })).status).toBe(405);
  });
});

describe("limits", () => {
  it("pages use PAGE_LIMIT by IP and LINK_LIMIT by secret", async () => {
    const { env, page, image, link } = makeEnv();
    await run(PAGE, env, { headers: { "cf-connecting-ip": "1.2.3.4" } });
    expect(page.calls).toEqual(["1.2.3.4"]);
    expect(link.calls).toEqual([SECRET]);
    expect(image.limit).not.toHaveBeenCalled();
  });
  it("images use IMAGE_LIMIT by IP and LINK_IMAGE_LIMIT by secret", async () => {
    const { env, page, image, link, linkImage } = makeEnv();
    await run(IMAGE, env, { headers: { "cf-connecting-ip": "1.2.3.4" } });
    expect(image.calls).toEqual(["1.2.3.4"]);
    expect(linkImage.calls).toEqual([SECRET]);
    expect(page.limit).not.toHaveBeenCalled();
    expect(link.limit).not.toHaveBeenCalled();
  });
  it("an image over the link limit gets a bare 429", async () => {
    const { env } = makeEnv({ linkImage: false });
    const res = await run(IMAGE, env);
    expect(res.status).toBe(429);
    expect(await res.text()).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("statics use only STATIC_LIMIT by IP; over it is a bare 429", async () => {
    const { env, page, image, link, linkImage, stat } = makeEnv();
    await run(STATIC, env, { headers: { "cf-connecting-ip": "1.2.3.4" } });
    expect(stat.calls).toEqual(["1.2.3.4"]);
    for (const l of [page, image, link, linkImage]) expect(l.limit).not.toHaveBeenCalled();
    const over = makeEnv({ stat: false });
    const res = await run(STATIC, over.env);
    expect(res.status).toBe(429);
    expect(await res.text()).toBe("");
  });
  it("keys an IPv6 client by its /64 on every limit", async () => {
    const { env, page, image, stat } = makeEnv();
    const a = { "cf-connecting-ip": "2001:db8:1:2:aaaa:bbbb:cccc:dddd" };
    const b = { "cf-connecting-ip": "2001:0db8:0001:0002::1" };
    await run(PAGE, env, { headers: a });
    await run(PAGE, env, { headers: b });
    await run(IMAGE, env, { headers: a });
    await run(STATIC, env, { headers: b });
    expect(new Set([...page.calls, ...image.calls, ...stat.calls])).toEqual(new Set(["2001:db8:1:2::/64"]));
  });
  it("keeps different /64s apart and IPv4 unchanged", async () => {
    const { env, page } = makeEnv();
    await run(PAGE, env, { headers: { "cf-connecting-ip": "2001:db8:1:3::5" } });
    await run(PAGE, env, { headers: { "cf-connecting-ip": "::ffff:5.6.7.8" } });
    expect(page.calls).toEqual(["2001:db8:1:3::/64", "5.6.7.8"]);
  });
  it("a page over the IP limit gets an HTML 429", async () => {
    const { env } = makeEnv({ page: false });
    const res = await run(PAGE, env);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    const body = await res.text();
    expect(body).toContain("Too many requests. Wait a minute, then try again.");
    expect(body).toContain('name="robots" content="noindex"');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("a page over the link limit gets the same 429", async () => {
    const { env } = makeEnv({ link: false });
    const res = await run(PAGE, env);
    expect(res.status).toBe(429);
    expect(await res.text()).toContain("Too many requests");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("an image over its limit gets a bare 429", async () => {
    const { env } = makeEnv({ image: false });
    const res = await run(IMAGE, env);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(await res.text()).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("a link over its limit does not refuse images", async () => {
    const { env } = makeEnv({ link: false });
    expect((await run(IMAGE, env)).status).toBe(200);
  });
});

describe("forwarding", () => {
  it("sends path and query to ORIGIN with gate and client IP, and only allowed headers", async () => {
    const { env } = makeEnv();
    await run(`${PAGE}?x=1`, env, {
      headers: {
        "cf-connecting-ip": "9.9.9.9",
        accept: "text/html",
        "if-none-match": '"e"',
        "user-agent": "UA",
        cookie: "sid=1",
        authorization: "Bearer t",
        "x-share-gate": "spoof",
        "x-forwarded-for": "6.6.6.6",
      },
    });
    const [target, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(target).toBe(`https://liminalbloom.app/s/${SECRET}?x=1`);
    expect(init.method).toBe("GET");
    const h = init.headers as Headers;
    expect(h.get("x-share-gate")).toBe("gate");
    expect(h.get("x-forwarded-for")).toBe("9.9.9.9");
    expect(h.get("accept")).toBe("text/html");
    expect(h.get("if-none-match")).toBe('"e"');
    expect(h.get("user-agent")).toBe("UA");
    expect(h.has("cookie")).toBe(false);
    expect(h.has("authorization")).toBe(false);
  });
  it("strips set-cookie and passes status, body and other headers", async () => {
    const { env } = makeEnv();
    fetchMock.mockResolvedValueOnce(new Response("page", { status: 404, headers: { "set-cookie": "a=b", "cache-control": "private, no-store", etag: '"z"' } }));
    const res = await run(PAGE, env);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("page");
    expect(res.headers.has("set-cookie")).toBe(false);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("etag")).toBe('"z"');
  });
  it("answers 502 when the app cannot be reached", async () => {
    const { env } = makeEnv();
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect((await run(PAGE, env)).status).toBe(502);
  });
  it("forwards HEAD as HEAD", async () => {
    const { env } = makeEnv();
    await run(PAGE, env, { method: "HEAD" });
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("HEAD");
  });
  it("fails closed with 503 when the gate secret is missing", async () => {
    const { env } = makeEnv({}, null);
    expect((await run(PAGE, env)).status).toBe(503);
    expect((await run(IMAGE, env)).status).toBe(503);
    expect((await run(STATIC, env)).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
