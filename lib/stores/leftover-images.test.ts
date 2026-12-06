import { describe, expect, it } from "vitest";

import { storeImagesToDelete } from "./leftover-images";

const listed = ["stores/s1/overrides/a.png", "stores/s1/products/old.png", "stores/s1/products/kept.png"];

describe("storeImagesToDelete", () => {
  it("takes everything of a standalone store except a path a product still names", () => {
    expect(storeImagesToDelete("s1", false, listed, new Set(["stores/s1/products/kept.png"]))).toEqual(["stores/s1/overrides/a.png", "stores/s1/products/old.png"]);
  });

  it("takes only overrides/ of a company store, and still skips a referenced one", () => {
    expect(storeImagesToDelete("s1", true, listed, new Set())).toEqual(["stores/s1/overrides/a.png"]);
    expect(storeImagesToDelete("s1", true, listed, new Set(["stores/s1/overrides/a.png"]))).toEqual([]);
  });
});
