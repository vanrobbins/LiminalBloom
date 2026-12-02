import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./faces", () => ({ planogramScope: () => ({ faces: [{ faceId: "f" }] }) }));
vi.mock("./queries", () => ({
  loadPlanogram: async () => ({
    row: { id: "r", dueDate: null },
    draft: { placements: [] },
    adjustments: { published: null },
    latest: { number: 1, publishedAt: new Date(0), placements: [{ productId: "p1" }] },
  }),
  loadVersion: async () => null,
}));
vi.mock("./product-looks", () => ({ productLooks: async () => ({ p1: { name: "Tee", priceCents: 4800 } }) }));

import { loadPrintable } from "./print-load";

describe("loadPrintable", () => {
  it("never carries a price in the looks, on any source", async () => {
    const where = { storeId: "s", storeName: "S", layout: {} as never, zoneName: null, timeZone: "UTC" };
    for (const pick of [{}, { draft: true }]) {
      const printable = await loadPrintable(where, "o", pick, true);
      expect(printable?.looks.p1).toMatchObject({ name: "Tee" });
      expect(JSON.stringify(printable)).not.toContain("priceCents");
    }
  });
});
