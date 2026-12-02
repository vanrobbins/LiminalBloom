import { describe, expect, it } from "vitest";

import { switchTarget } from "./store-switch";

const stores = [
  { id: "a", name: "Downtown" },
  { id: "b", name: "Mall" },
];

describe("switchTarget", () => {
  it("names another store of the person's", () => expect(switchTarget(stores, "a", "b")).toEqual({ id: "b", name: "Mall" }));
  it("is null for the active store, a store they are not in, and a missing or repeated value", () => {
    expect(switchTarget(stores, "a", "a")).toBeNull();
    expect(switchTarget(stores, "a", "zzz")).toBeNull();
    expect(switchTarget(stores, "a", undefined)).toBeNull();
    expect(switchTarget(stores, "a", ["b", "b"])).toBeNull();
  });
});

import { printPath } from "./print";

describe("printPath", () => {
  it("is the published print page, or the past version on screen", () => {
    expect(printPath("fx")).toBe("/print/planograms/fx");
    expect(printPath("fx", null)).toBe("/print/planograms/fx");
    expect(printPath("fx", 3)).toBe("/print/planograms/fx?version=3");
    expect(printPath("fx", null, true)).toBe("/print/planograms/fx?draft");
    expect(printPath("fx", 3, true)).toBe("/print/planograms/fx?version=3");
  });
});
