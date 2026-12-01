import { describe, expect, it } from "vitest";

import type { ColorwayCard } from "@/lib/products/colorways";
import type { SearchResult } from "@/lib/products/queries";

import { viewOf } from "./colorway-view";

const base = { styleNumber: null, brand: null, sizeRange: "", sizeIsOwn: false, swatch: null, texture: "solid" as const, version: 1, statusVersion: 1, categoryId: "c", categoryName: "Pants", imageKey: null };
const navy: ColorwayCard = { ...base, id: "navy", name: "Linen pant", color: "Navy", status: "in_stock", carried: true, locations: [] };
const olive: ColorwayCard = { ...base, id: "olive", name: "Linen pant", color: "Olive", status: "sold_out", carried: false, locations: [], sizes: [{ id: "s1", label: "30", sku: null, position: 0 }] };
const result: SearchResult = { ...navy, adjustedOff: [], colorways: [navy, olive], styleId: "style" };

describe("viewOf", () => {
  it("is the result itself for its own colorway, or one it does not list", () => {
    expect(viewOf(result, undefined)).toBe(result);
    expect(viewOf(result, "navy")).toBe(result);
    expect(viewOf(result, "gone")).toBe(result);
  });

  it("shows another colorway's own status, carried flag and sizes, keeping every dot", () => {
    const view = viewOf(result, "olive");
    expect(view).toMatchObject({ id: "olive", color: "Olive", status: "sold_out", carried: false, styleId: "style" });
    expect(view.sizes?.map((s) => s.label)).toEqual(["30"]);
    expect(view.colorways).toBe(result.colorways);
  });
});
