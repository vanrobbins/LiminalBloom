import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const run = vi.hoisted(() => vi.fn(async () => ({ deleted: { sessions: 3 }, failed: [], sweep: { tried: 0, clean: 0 } })));
vi.mock("@/lib/retention/run", () => ({ runRetention: run }));

import { GET } from "./route";

const ask = (authorization?: string) => GET(new Request("http://localhost/api/cron/retention", { headers: authorization ? { authorization } : {} }));

beforeEach(() => run.mockClear());
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/retention", () => {
  it("is 503 and runs nothing while CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await ask("Bearer anything")).status).toBe(503);
    expect(run).not.toHaveBeenCalled();
  });

  it("is 401 for no header, a wrong secret or another scheme, and runs nothing", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    for (const header of [undefined, "Bearer wrong", "Bearer s3cret-value-and-more", "Basic s3cret-value", "s3cret-value"]) {
      expect((await ask(header)).status, String(header)).toBe(401);
    }
    expect(run).not.toHaveBeenCalled();
  });

  it("is 200 with the counts for the right secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    const res = await ask("Bearer s3cret-value");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: { sessions: 3 }, failed: [], sweep: { tried: 0, clean: 0 } });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
