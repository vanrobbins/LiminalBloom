import { describe, expect, it } from "vitest";

import type { PlanogramScope, ProductLook, SnapshotEntry } from "@/lib/planograms/types";

import { assemble, sharedProductIds } from "./shared-view";

// A new key on ProductLook makes this fail to compile until it is listed here, and then the runtime check below
// fails until `look()` in shared-view.ts either allowlists or drops it on purpose. `priceCents` is dropped on purpose (0.7.7):
// a public link never shows a price, so it is the one key left off the list.
const LOOK_KEYS = { imageKey: true, categoryName: true, swatch: true, texture: true, colorWord: true, status: true } satisfies Record<Exclude<keyof ProductLook, "priceCents">, true>;

const scope: PlanogramScope = {
  fixtureId: "fx",
  fixtureName: "Denim wall",
  isSet: true,
  isRun: true,
  faces: [{ faceId: "f1", fixtureId: "fx", fixtureName: "Denim wall", fixtureType: "table", side: "top", setSide: null, label: "Upper", corner: true, back: true, columns: 6, rows: 3, fixtureHeight: 40 }],
};
const entry = (productId: string): SnapshotEntry => ({
  faceId: "f1", faceLabel: "Upper", side: "top", fixtureId: "fx", fixtureName: "Denim wall", productId, productName: "Pant", styleNumber: "S1", brand: "Acme",
  presentation: "folded", col: 0, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 3, depth: 1,
});
const fullLook: ProductLook = { imageKey: "k", categoryName: "Pants", swatch: "#000", texture: "denim", colorWord: "Black", status: "sold_out", priceCents: 4850 };

const view = (looks: Record<string, ProductLook>) =>
  assemble({ storeName: "Downtown", zoneName: "Denim", scope, version: 4, publishedAt: new Date("2026-11-28T12:00:00Z"), adjustedAt: null, floor: [entry("p1"), entry("p1"), entry("p2")], looks });
const keys = (o: object) => Object.keys(o).sort();

describe("shared planogram allowlist", () => {
  it("pins the payload's keys", () => {
    const v = view({ p1: fullLook });
    expect(keys(v)).toEqual(["adjustedAt", "entries", "fixtureName", "looks", "publishedAt", "scope", "storeName", "version", "zoneName"]);
    expect(keys(v.scope)).toEqual(["faces", "fixtureId", "fixtureName", "isRun", "isSet"]);
    expect(keys(v.scope.faces[0])).toEqual(["back", "columns", "corner", "faceId", "fixtureHeight", "fixtureId", "fixtureName", "fixtureType", "label", "rows", "setSide", "side"]);
    expect(keys(v.entries[0])).toEqual(["col", "colSpan", "depth", "faceId", "faceLabel", "fixtureId", "fixtureName", "pieceCount", "presentation", "productId", "productName", "row", "rowSpan", "side", "styleNumber"]);
  });

  it("pins every look key, and drops what is not on the list", () => {
    expect(keys(view({ p1: fullLook }).looks.p1)).toEqual(keys(LOOK_KEYS));
    const rogue = { ...fullLook, stock: 12, price: 49, quantity: 3, storeId: "s", companyId: "c" } as ProductLook;
    expect(keys(view({ p1: rogue }).looks.p1)).toEqual(keys(LOOK_KEYS));
  });

  it("never carries a price, in a look or anywhere in the payload", () => {
    const v = view({ p1: fullLook });
    expect(v.looks.p1).not.toHaveProperty("priceCents");
    expect(JSON.stringify(v)).not.toMatch(/price|4850|[$]/i);
  });

  it("lets only the sold-out status through, and drops brand from entries", () => {
    expect(view({ p1: { ...fullLook, status: "on_sale" } }).looks.p1).not.toHaveProperty("status");
    expect(view({ p1: { ...fullLook, status: "in_stock" } }).looks.p1).not.toHaveProperty("status");
    expect(view({ p1: fullLook }).looks.p1.status).toBe("sold_out");
    expect(JSON.stringify(view({ p1: fullLook }))).not.toContain("Acme");
  });

  it("lists each product once", () => {
    expect(sharedProductIds(view({}))).toEqual(["p1", "p2"]);
  });
});
