// When a search box entry counts as text to search for.

import { describe, expect, it } from "vitest";

import { isTextQuery } from "./queries";

describe("isTextQuery", () => {
  it("needs two characters including a letter or digit", () => {
    expect([isTextQuery("a"), isTextQuery("ab"), isTextQuery("--"), isTextQuery("é1")]).toEqual([false, true, false, true]);
  });
});
