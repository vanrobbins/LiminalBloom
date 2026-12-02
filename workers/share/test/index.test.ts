import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import worker, { type ShareEnv } from "../src/index";

const SECRET = "A".repeat(43);
const UUID = "123e4567-e89b-42d3-a456-426614174000";
const PAGE = `https://share.liminalbloom.app/s/${SECRET}`;
const IMAGE = `${PAGE}/images/${UUID}`;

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
function makeEnv(over: Partial<Record<"page" | "image" | "link", boolean>> = {}, secret: string | null = "gate") {
  const page = limiter(over.page ?? true);
  const image = limiter(over.image ?? true);
  const link = limiter(over.link ?? true);
  const env = { PAGE_LIMIT: page, IMAGE_LIMIT: image, LINK_LIMIT: link, ORIGIN: "https://liminalbloom.app", SHARE_GATE_SECRET: secret ?? undefined } as unknown as ShareEnv;
  return { env, page, image, link };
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
  ])("404 without any call for %s", async (url) => {
    const { env, page, image, link } = makeEnv();
    expect((await run(url, env)).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(page.limit).not.toHaveBeenCalled();
    expect(image.limit).not.toHaveBeenCalled();
    expect(link.limit).not.toHaveBeenCalled();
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
  it("images use only IMAGE_LIMIT by IP", async () => {
    const { env, page, image, link } = makeEnv();
    await run(IMAGE, env, { headers: { "cf-connecting-ip": "1.2.3.4" } });
    expect(image.calls).toEqual(["1.2.3.4"]);
    expect(page.limit).not.toHaveBeenCalled();
    expect(link.limit).not.toHaveBeenCalled();
  });
  it("a page over the IP limit gets an HTML 429", async () => {
    const { env } = makeEnv({ page: false });
    const res = await run(PAGE, env);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(res.headers.get("content-type")).toContain("text/html");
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
  it("forwards HEAD as HEAD", async () => {
    const { env } = makeEnv();
    await run(PAGE, env, { method: "HEAD" });
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("HEAD");
  });
  it("fails closed with 503 when the gate secret is missing", async () => {
    const { env } = makeEnv({}, null);
    expect((await run(PAGE, env)).status).toBe(503);
    expect((await run(IMAGE, env)).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
