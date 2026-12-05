import { describe, expect, it } from "vitest";

import { makeLimiter } from "./index";

describe("makeLimiter", () => {
  it("is a working memory limiter when Upstash is off", async () => {
    const limiter = makeLimiter({ limits: "memory" });
    const rule = { name: "t", max: 1, windowSec: 60 };
    expect((await limiter.limit("k", rule)).ok).toBe(true);
    expect((await limiter.limit("k", rule)).ok).toBe(false);
  });
});
