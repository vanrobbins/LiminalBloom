import { describe, expect, it } from "vitest";

import { DEFAULT_MODEL, orderModels, pickDefaultModel } from "./models";
import { failureText } from "./messages";
import type { AiFailure } from "./types";

const m = (id: string) => ({ id, name: id });

describe("orderModels", () => {
  it("puts known ids first in the known order, dated ids too, and keeps the rest in the provider's order", () => {
    const out = orderModels([m("z"), m("claude-opus-5-5"), m("a"), m("claude-sonnet-5-5-2026")], ["claude-sonnet-5-5", "claude-opus-5-5"]);
    expect(out.map((x) => x.id)).toEqual(["claude-sonnet-5-5-2026", "claude-opus-5-5", "z", "a"]);
  });
  it("does not treat a longer id that merely starts the same as known", () => {
    expect(orderModels([m("claude-sonnet-5-50"), m("claude-sonnet-5-5")], ["claude-sonnet-5-5"]).map((x) => x.id)).toEqual(["claude-sonnet-5-5", "claude-sonnet-5-50"]);
  });
});

describe("pickDefaultModel", () => {
  it("picks Sonnet 5.5 when offered, else the first, else nothing", () => {
    expect(pickDefaultModel([m("a"), m(DEFAULT_MODEL)])).toBe(DEFAULT_MODEL);
    expect(pickDefaultModel([m("a"), m("b")])).toBe("a");
    expect(pickDefaultModel([])).toBeNull();
  });
});

describe("failureText", () => {
  const reasons: AiFailure[] = ["off", "not_connected", "capped", "key_rejected", "rate_limited", "model_unavailable", "provider_error", "timeout", "bad_response", "out_of_credit", "key_unreadable"];
  it("words every reason in plain language with no jargon", () => {
    for (const r of reasons) expect(failureText(r)).toMatch(/^[A-Z].*\.$/);
    expect(failureText("key_unreadable")).toBe("Ask your Store Manager to reconnect AI.");
    expect(failureText("key_unreadable", "anthropic", true)).toBe("Reconnect AI on the Store page.");
    expect(failureText("out_of_credit")).toBe("Anthropic says this account is out of credit. Add credit in Anthropic's console.");
    expect(failureText("key_rejected")).toBe("Anthropic didn't accept this key. Check it and try again.");
    expect(reasons.map((r) => failureText(r)).join(" ")).not.toMatch(/token|adapter|seal|encrypt|callAi|outcome/i);
  });
});

describe("modelLabel", () => {
  it("names Claude ids, and leaves other ids as they are", async () => {
    const { modelLabel } = await import("./models");
    expect(modelLabel("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
    expect(modelLabel("claude-opus-5-5-20261001")).toBe("Claude Opus 5.5");
    expect(modelLabel("gpt-x")).toBe("gpt-x");
  });
});
