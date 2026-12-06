import { afterEach, describe, expect, it, vi } from "vitest";

import { anthropicAdapter } from "./adapters/anthropic";
import { aiFetch, fakeFetch } from "./fake-fetch";

afterEach(() => vi.unstubAllEnvs());

describe("aiFetch", () => {
  it("is the real fetch unless E2E is on", () => {
    vi.stubEnv("E2E", "");
    expect(aiFetch()).toBe(globalThis.fetch);
  });
  it("is the fake under E2E, never on a production deploy", () => {
    vi.stubEnv("E2E", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(aiFetch()).toBe(fakeFetch);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(aiFetch()).toBe(globalThis.fetch);
  });
});

describe("the fake, through the real adapter", () => {
  it("lists models for a good key and refuses the bad and busy ones with the adapter's own reasons", async () => {
    const good = await anthropicAdapter.listModels("sk-ant-fake-good-1", { fetch: fakeFetch });
    expect(good.ok && good.models.map((m) => m.id).slice(0, 3)).toEqual(["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"]);
    expect(await anthropicAdapter.listModels("sk-ant-fake-bad-1", { fetch: fakeFetch })).toEqual({ ok: false, reason: "key_rejected" });
    expect(await anthropicAdapter.listModels("sk-ant-fake-busy-1", { fetch: fakeFetch })).toEqual({ ok: false, reason: "rate_limited" });
    expect(await anthropicAdapter.listModels("anything-else", { fetch: fakeFetch })).toEqual({ ok: false, reason: "key_rejected" });
  });
  it("answers a message for a good key", async () => {
    const request = { purpose: "auto_build", messages: [{ role: "user" as const, content: "Hi" }], maxTokens: 10 };
    expect(await anthropicAdapter.send({ key: "sk-ant-fake-good-1", model: "claude-sonnet-5-5", request, fetch: fakeFetch })).toEqual({ ok: true, text: "Fake reply.", truncated: false, tokensIn: 10, tokensOut: 5 });
  });
});
