import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { loadAdapter } from "./index";

describe("the adapter registry", () => {
  it("loads the Anthropic adapter on request", async () => {
    const adapter = await loadAdapter("anthropic");
    expect(adapter.provider).toBe("anthropic");
    expect(adapter.knownModels[0]).toBe("claude-sonnet-5-5");
  });
  it("imports no adapter statically: they load only when asked", () => {
    const source = readFileSync(resolve(__dirname, "index.ts"), "utf8");
    expect(source).not.toMatch(/^import .* from "\.\/anthropic"/m);
    expect(source).toMatch(/await import\("\.\/anthropic"\)/);
  });
});
