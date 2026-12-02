import { describe, expect, it } from "vitest";

import { colorwayOfProps } from "./colorway-of";

describe("colorwayOfProps", () => {
  it("carries the source's price so Add colorway prefills it", () => {
    expect(colorwayOfProps("s1", { name: "Tee", brand: null, categoryId: "c1", priceCents: 6450 })).toEqual({ sourceId: "s1", name: "Tee", brand: null, categoryId: "c1", priceCents: 6450 });
  });
});
