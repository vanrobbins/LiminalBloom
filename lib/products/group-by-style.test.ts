import { describe, expect, it } from "vitest";

import { groupByStyle } from "./group-by-style";

describe("groupByStyle", () => {
  it("gathers a style's members where its first one ranked and keeps the rest in order", () => {
    const list = [{ id: "a1", styleId: "A" }, { id: "x" }, { id: "a2", styleId: "A" }, { id: "b1", styleId: "B" }, { id: "y" }, { id: "b2", styleId: "B" }];
    expect(groupByStyle(list).map((i) => i.id)).toEqual(["a1", "a2", "x", "b1", "b2", "y"]);
  });
});
