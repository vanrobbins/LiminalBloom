import { describe, expect, it, vi } from "vitest";

import { anthropicAdapter, ANTHROPIC_BASE } from "./anthropic";

const KEY = "sk-ant-api03-SECRETSECRETSECRETSECRET1234";
const reply = (status: number, body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const fetching = (res: Response | (() => never)) => vi.fn(async (..._args: Parameters<typeof fetch>) => (typeof res === "function" ? res() : res));
const request = { purpose: "auto_build", system: "Be brief.", messages: [{ role: "user" as const, content: "Hi" }], maxTokens: 100 };
const good = { content: [{ type: "text", text: "Hello" }, { type: "tool_use" }, { type: "text", text: " there" }], stop_reason: "end_turn", usage: { input_tokens: 12, output_tokens: 7 } };
const send = (f: typeof fetch, over = {}) => anthropicAdapter.send({ key: KEY, model: "claude-sonnet-5-5", request, fetch: f, ...over });

describe("listModels", () => {
  it("asks the constant URL with the key only in x-api-key, and keeps known models first", async () => {
    const f = fetching(reply(200, { data: [{ id: "claude-old-1", display_name: "Old" }, { id: "claude-opus-5-5", display_name: "Claude Opus 5.5" }, { id: "claude-sonnet-5-5-20261101" }] }));
    const result = await anthropicAdapter.listModels(KEY, { fetch: f as never });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`${ANTHROPIC_BASE}/v1/models?limit=100`);
    expect(init?.method).toBe("GET");
    expect(init?.headers).toEqual({ "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" });
    expect(result).toEqual({ ok: true, models: [{ id: "claude-sonnet-5-5-20261101", name: "claude-sonnet-5-5-20261101" }, { id: "claude-opus-5-5", name: "Claude Opus 5.5" }, { id: "claude-old-1", name: "Old" }] });
  });

  it.each([[401, "key_rejected"], [403, "key_rejected"], [429, "rate_limited"], [500, "provider_error"], [529, "provider_error"]])("maps %i to %s", async (status, reason) => {
    expect(await anthropicAdapter.listModels(KEY, { fetch: fetching(reply(status, { error: { message: `bad ${KEY}` } })) as never })).toEqual({ ok: false, reason });
  });

  it("reads junk or a wrong shape as bad_response, and a network error as provider_error", async () => {
    expect(await anthropicAdapter.listModels(KEY, { fetch: fetching(reply(200, "<html>")) as never })).toEqual({ ok: false, reason: "bad_response" });
    expect(await anthropicAdapter.listModels(KEY, { fetch: fetching(reply(200, { nope: 1 })) as never })).toEqual({ ok: false, reason: "bad_response" });
    expect(await anthropicAdapter.listModels(KEY, { fetch: fetching(() => { throw new TypeError(`getaddrinfo failed ${KEY}`); }) as never })).toEqual({ ok: false, reason: "provider_error" });
  });
});

describe("send", () => {
  it("posts the exact body and headers to the constant URL, and joins the text blocks", async () => {
    const f = fetching(reply(200, good));
    const signal = AbortSignal.timeout(5000);
    const result = await send(f as never, { signal });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`${ANTHROPIC_BASE}/v1/messages`);
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" });
    expect(JSON.parse(init?.body as string)).toEqual({ model: "claude-sonnet-5-5", max_tokens: 100, messages: [{ role: "user", content: "Hi" }], system: "Be brief." });
    expect(init?.signal).toBe(signal);
    expect(result).toEqual({ ok: true, text: "Hello there", truncated: false, tokensIn: 12, tokensOut: 7 });
  });

  it("leaves system out when there is none, and flags a max_tokens stop as truncated", async () => {
    const f = fetching(reply(200, { ...good, stop_reason: "max_tokens" }));
    const result = await send(f as never, { request: { ...request, system: undefined } });
    expect(JSON.parse(f.mock.calls[0][1]?.body as string)).not.toHaveProperty("system");
    expect(result).toMatchObject({ ok: true, truncated: true });
  });

  it.each([[401, "key_rejected"], [403, "key_rejected"], [404, "model_unavailable"], [429, "rate_limited"], [500, "provider_error"], [503, "provider_error"], [529, "provider_error"]])("maps %i to %s with no tokens", async (status, reason) => {
    expect(await send(fetching(reply(status, { error: { message: "x" } })) as never)).toEqual({ ok: false, reason, tokensIn: 0, tokensOut: 0 });
  });

  it("reads a 400 as model_unavailable only when it names the model", async () => {
    expect(await send(fetching(reply(400, { error: { message: "model: claude-x is not available" } })) as never)).toMatchObject({ reason: "model_unavailable" });
    expect(await send(fetching(reply(400, { error: { message: "messages: too long" } })) as never)).toMatchObject({ reason: "provider_error" });
    expect(await send(fetching(reply(400, { error: { message: "max_tokens: 9000 is too large for model claude-x" } })) as never)).toMatchObject({ reason: "provider_error" });
    expect(await send(fetching(reply(400, { error: { type: "not_found_error", message: "gone" } })) as never)).toMatchObject({ reason: "model_unavailable" });
    expect(await send(fetching(reply(400, { error: { type: "invalid_request_error", message: "Your credit balance is too low to access the API." } })) as never)).toMatchObject({ reason: "out_of_credit" });
    expect(await send(fetching(reply(400, "<html>")) as never)).toMatchObject({ reason: "provider_error" });
  });

  it("maps an abort or timeout to timeout and any other throw to provider_error", async () => {
    const abort = () => { throw new DOMException("aborted", "AbortError"); };
    const slow = () => { throw new DOMException("timed out", "TimeoutError"); };
    expect(await send(fetching(abort) as never)).toMatchObject({ ok: false, reason: "timeout" });
    expect(await send(fetching(slow) as never)).toMatchObject({ ok: false, reason: "timeout" });
    expect(await send(fetching(() => { throw new Error(`socket hang up ${KEY}`); }) as never)).toMatchObject({ ok: false, reason: "provider_error" });
  });

  it("reads junk JSON, a missing usage or no text block as bad_response (keeping the tokens when it has them)", async () => {
    expect(await send(fetching(reply(200, "not json")) as never)).toEqual({ ok: false, reason: "bad_response", tokensIn: 0, tokensOut: 0 });
    expect(await send(fetching(reply(200, { content: [{ type: "text", text: "x" }] })) as never)).toMatchObject({ reason: "bad_response" });
    expect(await send(fetching(reply(200, { content: [{ type: "tool_use" }], usage: { input_tokens: 3, output_tokens: 1 } })) as never)).toEqual({ ok: false, reason: "bad_response", tokensIn: 3, tokensOut: 1 });
  });

  it("never carries the key or a provider's error text in anything it returns", async () => {
    const outcomes = [
      await send(fetching(reply(401, { error: { message: `invalid key ${KEY}` } })) as never),
      await send(fetching(reply(500, `boom ${KEY}`)) as never),
      await send(fetching(() => { throw new Error(`failed for ${KEY}`); }) as never),
      await anthropicAdapter.listModels(KEY, { fetch: fetching(reply(429, `${KEY}`)) as never }),
    ];
    for (const o of outcomes) expect(JSON.stringify(o)).not.toContain("SECRET");
  });
});
