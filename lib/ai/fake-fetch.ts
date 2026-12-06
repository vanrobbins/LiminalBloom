// The `fetch` the adapters use (0.8.7 spec §6). Normally the real one. Under e2e (`E2E=1`, never a production deploy) a fake that
// answers the two Anthropic paths, so the real adapter code runs end to end with no real key anywhere:
//   sk-ant-fake-good…  works;  sk-ant-fake-bad…  401;  sk-ant-fake-busy…  429;  any other key  401.

import "server-only";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const MODELS = [
  { id: "claude-opus-5-5", display_name: "Claude Opus 5.5" },
  { id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5" },
  { id: "claude-haiku-5-5", display_name: "Claude Haiku 5.5" },
  { id: "claude-older-1", display_name: "Claude Older 1" },
];

export const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
  const key = new Headers(init?.headers).get("x-api-key") ?? "";
  if (key.startsWith("sk-ant-fake-busy")) return json(429, { type: "error", error: { type: "rate_limit_error", message: "slow down" } });
  if (!key.startsWith("sk-ant-fake-good")) return json(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
  if (url.pathname === "/v1/models") return json(200, { data: MODELS, has_more: false });
  if (url.pathname === "/v1/messages") return json(200, { content: [{ type: "text", text: "Fake reply." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } });
  return json(404, { type: "error", error: { type: "not_found_error", message: "no such path" } });
};

export function aiFetch(): typeof fetch {
  return process.env.E2E === "1" && process.env.VERCEL_ENV !== "production" ? fakeFetch : globalThis.fetch;
}
