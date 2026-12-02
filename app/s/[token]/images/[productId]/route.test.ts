// The shared image route with the link, the planogram and Blob stood in: every failure is one bare 404.

import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ look: vi.fn(), view: vi.fn(), path: vi.fn(), get: vi.fn() }));
vi.mock("@/lib/share/lookup", () => ({ lookShareLink: m.look }));
vi.mock("@/lib/share/shared-view", () => ({ sharedFloorProductIds: m.view }));
vi.mock("@/lib/products/queries", () => ({ productImagePath: m.path }));
vi.mock("@/lib/products/images", () => ({ getImage: m.get }));

const { GET } = await import("./route");

const TOKEN = "a".repeat(43);
const call = (productId: string, headers: Record<string, string> = {}) =>
  GET(new Request(`http://localhost/s/${TOKEN}/images/${productId}`, { headers }), { params: Promise.resolve({ token: TOKEN, productId }) });

const pid = randomUUID();
beforeEach(() => {
  m.look.mockReset().mockResolvedValue({ linkId: "l1", storeId: "s1", planogramId: "p1" });
  m.view.mockReset().mockResolvedValue([pid]);
  m.path.mockReset().mockResolvedValue("stores/s1/a.webp");
  m.get.mockReset().mockResolvedValue({ statusCode: 200, stream: new Blob(["img"]).stream(), blob: { contentType: "image/webp", etag: '"e1"' } });
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /s/[token]/images/[productId]", () => {
  it("is 404 when the gate header is missing or wrong, before any lookup", async () => {
    vi.stubEnv("SHARE_GATE_SECRET", "k");
    expect((await call(pid)).status).toBe(404);
    expect((await call(pid, { "x-share-gate": "nope" })).status).toBe(404);
    expect(m.look).not.toHaveBeenCalled();
  });

  it("is 503 in production without a secret", async () => {
    vi.stubEnv("SHARE_GATE_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "production");
    expect((await call(pid)).status).toBe(503);
    expect(m.look).not.toHaveBeenCalled();
  });

  it("is 404 for a dead link or a bad product id", async () => {
    m.look.mockResolvedValue(null);
    expect((await call(pid)).status).toBe(404);
    expect((await call("not-a-uuid")).status).toBe(404);
  });

  it("is 404 for a product that is not on the shared planogram", async () => {
    expect((await call(randomUUID())).status).toBe(404);
    expect(m.get).not.toHaveBeenCalled();
  });

  it("is 404 when the planogram has no published version", async () => {
    m.view.mockResolvedValue(null);
    expect((await call(pid)).status).toBe(404);
  });

  it("streams a planogram product with the 5-minute private cache and sandbox headers", async () => {
    vi.stubEnv("SHARE_GATE_SECRET", "k");
    const response = await call(pid, { "x-share-gate": "k" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    expect(response.headers.get("content-security-policy")).toBe("sandbox");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(m.path).toHaveBeenCalledWith("s1", pid);
  });

  it("answers 304 when the browser's copy is current", async () => {
    m.get.mockResolvedValue({ statusCode: 304, stream: null, blob: { contentType: "image/webp", etag: '"e1"' } });
    const response = await call(pid, { "if-none-match": '"e1"' });
    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe('"e1"');
  });
});
