import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createDb = vi.hoisted(() => vi.fn((url: string) => ({ url })));
vi.mock("@liminal-bloom/db", () => ({ createDb }));

const saved = { pooled: process.env.DATABASE_URL_POOLED, direct: process.env.DATABASE_URL };

beforeEach(() => {
  vi.resetModules();
  createDb.mockClear();
});

afterEach(() => {
  for (const [key, value] of [["DATABASE_URL_POOLED", saved.pooled], ["DATABASE_URL", saved.direct]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("getDb", () => {
  it("falls back to DATABASE_URL when the pooled one is blank", async () => {
    process.env.DATABASE_URL_POOLED = "";
    process.env.DATABASE_URL = "postgres://direct";
    const { getDb } = await import("./db");
    getDb();
    expect(createDb.mock.calls[0][0]).toBe("postgres://direct");
  });

  it("prefers the pooled URL, and throws when both are blank", async () => {
    process.env.DATABASE_URL_POOLED = "postgres://pooled";
    process.env.DATABASE_URL = "postgres://direct";
    let { getDb } = await import("./db");
    getDb();
    expect(createDb.mock.calls[0][0]).toBe("postgres://pooled");
    vi.resetModules();
    process.env.DATABASE_URL_POOLED = "";
    process.env.DATABASE_URL = "";
    ({ getDb } = await import("./db"));
    expect(() => getDb()).toThrow("DATABASE_URL is not set");
  });
});
