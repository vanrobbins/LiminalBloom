import { afterEach, describe, expect, it, vi } from "vitest";

import { gateOpen } from "./gate";

const h = (value?: string) => new Headers(value === undefined ? {} : { "x-share-gate": value });

afterEach(() => vi.unstubAllEnvs());

describe("gateOpen", () => {
  it("accepts the right secret", () => {
    vi.stubEnv("SHARE_GATE_SECRET", "s3cret");
    expect(gateOpen(h("s3cret"))).toBe("open");
  });
  it("refuses a missing, wrong or different-length secret", () => {
    vi.stubEnv("SHARE_GATE_SECRET", "s3cret");
    expect(gateOpen(h())).toBe("refused");
    expect(gateOpen(h("s3creT"))).toBe("refused");
    expect(gateOpen(h("s3"))).toBe("refused");
  });
  it("is closed in production without a secret", () => {
    vi.stubEnv("SHARE_GATE_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(gateOpen(h())).toBe("closed");
  });
  it("is open without a secret outside production", () => {
    vi.stubEnv("SHARE_GATE_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(gateOpen(h())).toBe("open");
    vi.stubEnv("VERCEL_ENV", "");
    expect(gateOpen(h())).toBe("open");
  });
  it("still checks the header in production when the secret is set", () => {
    vi.stubEnv("SHARE_GATE_SECRET", "k");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(gateOpen(h("k"))).toBe("open");
    expect(gateOpen(h("x"))).toBe("refused");
  });
});
