import { describe, expect, it } from "vitest";

import { overLimit, tooMany } from "../src/limit";

/** A stand-in limiter allowing `max` calls per key. */
function limiter(max: number) {
  const counts = new Map<string, number>();
  return {
    keys: counts,
    async limit({ key }: { key: string }) {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return { success: n <= max };
    },
  };
}

const req = (ip?: string) => new Request("https://realtime.liminalbloom.app/", { headers: ip ? { "cf-connecting-ip": ip } : {} });

describe("overLimit", () => {
  it("counts each IP separately", async () => {
    const env = { LIMITER: limiter(2) };
    expect(await overLimit(req("1.1.1.1"), env)).toBe(false);
    expect(await overLimit(req("1.1.1.1"), env)).toBe(false);
    expect(await overLimit(req("1.1.1.1"), env)).toBe(true);
    expect(await overLimit(req("2.2.2.2"), env)).toBe(false);
  });

  it("puts requests without an IP in one shared bucket", async () => {
    const env = { LIMITER: limiter(1) };
    await overLimit(req(), env);
    expect(env.LIMITER.keys.get("unknown")).toBe(1);
  });
});

describe("tooMany", () => {
  it("is a bare 429 with Retry-After", async () => {
    const res = tooMany();
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(await res.text()).toBe("");
  });
});
