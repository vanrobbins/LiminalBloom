import { afterEach, describe, expect, it, vi } from "vitest";

import { aiEnabled } from "./enabled";

afterEach(() => vi.unstubAllEnvs());

describe("aiEnabled", () => {
  it("is on only for AI_ENABLED=1", () => {
    vi.stubEnv("AI_ENABLED", "1");
    expect(aiEnabled()).toBe(true);
    for (const v of ["", "0", "true", "yes"]) {
      vi.stubEnv("AI_ENABLED", v);
      expect(aiEnabled()).toBe(false);
    }
  });
});
