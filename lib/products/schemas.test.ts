import { describe, expect, it } from "vitest";

import { categoryInput, fieldErrors, productInput, searchInput } from "./schemas";

const valid = {
  name: " High-Rise Pant ",
  styleNumber: "HRP-01",
  categoryId: "6f1c3b4e-8a43-4b8e-9b5d-4f7c2a1e9d10",
  color: "Black",
  sizeRange: "24–34",
  status: "in_stock",
  overrides: { side_hung: null, face_out: null, folded: { columns: 2, rows: 2 } },
};

describe("product input price", () => {
  it("turns the typed price into priceCents, and none into null", () => {
    expect(productInput.parse({ ...valid, price: "$48.50" }).priceCents).toBe(4850);
    expect(productInput.parse({ ...valid, price: "" }).priceCents).toBeNull();
    expect(productInput.parse(valid).priceCents).toBeNull();
  });

  it("names the price field with its message", () => {
    for (const [price, message] of [["0", "Enter a price like 48 or 48.50."], ["abc", "Enter a price like 48 or 48.50."], ["100000", "Keep the price under $100,000."], ["0,048", "Enter a price like 48 or 48.50."], [48, "Enter a price like 48 or 48.50."], [null, "Enter a price like 48 or 48.50."]]) {
      const result = productInput.safeParse({ ...valid, price });
      expect(result.success).toBe(false);
      if (!result.success) expect(fieldErrors(result.error).price).toBe(message);
    }
  });
});

describe("product input", () => {
  it("trims and accepts a valid product", () => {
    const parsed = productInput.parse(valid);
    expect(parsed.name).toBe("High-Rise Pant");
  });

  it("refuses an empty name and an out-of-range footprint, naming the field", () => {
    const result = productInput.safeParse({ ...valid, name: "  ", overrides: { side_hung: { columns: 49, rows: 1 }, face_out: null, folded: null } });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = fieldErrors(result.error);
      expect(errors.name).toBe("Enter a name.");
      expect(errors.overrides).toBe("Space on the fixture is ½ to 24 ft wide and 1 to 24 rows high.");
    }
  });

  it("saves a blank or missing style number and brand as null", () => {
    expect(productInput.parse({ ...valid, styleNumber: "   ", brand: "" })).toMatchObject({ styleNumber: null, brand: null });
    const { styleNumber: _style, ...bare } = valid;
    expect(productInput.parse(bare)).toMatchObject({ styleNumber: null, brand: null });
  });

  it("trims a brand and keeps it when it is set", () => {
    expect(productInput.parse({ ...valid, brand: "  Levi's " })).toMatchObject({ brand: "Levi's" });
  });

  it("keeps the style number's limit of 40 and the brand's of 60, naming the field", () => {
    expect(productInput.parse({ ...valid, styleNumber: "x".repeat(40) }).styleNumber).toHaveLength(40);
    expect(productInput.parse({ ...valid, brand: "x".repeat(60) }).brand).toHaveLength(60);
    const result = productInput.safeParse({ ...valid, styleNumber: "x".repeat(41), brand: "y".repeat(61) });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = fieldErrors(result.error);
      expect(errors.styleNumber).toBe("Keep a style number under 40 characters.");
      expect(errors.brand).toBe("Keep a brand under 60 characters.");
    }
  });

  it("takes null for a size range that follows the category", () => {
    expect(productInput.parse({ ...valid, sizeRange: null }).sizeRange).toBeNull();
  });

  it("keeps a swatch only as #rrggbb, lower case, and a known texture", () => {
    expect(productInput.parse({ ...valid, swatch: "#1F3A5C", texture: "denim" })).toMatchObject({ swatch: "#1f3a5c", texture: "denim" });
    expect(productInput.parse(valid)).toMatchObject({ swatch: null, texture: "solid" });
    expect(productInput.safeParse({ ...valid, swatch: "navy" }).success).toBe(false);
    expect(productInput.safeParse({ ...valid, swatch: "#12345" }).success).toBe(false);
    expect(productInput.safeParse({ ...valid, texture: "plaid" }).success).toBe(false);
  });
});

describe("category input", () => {
  it("has no stack limit, and a size range that defaults to none", () => {
    const parsed = categoryInput.parse({ name: "Denim", sideHungColumns: 1, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 2, foldedRows: 2, stackLimit: 8 });
    expect(parsed).not.toHaveProperty("stackLimit");
    expect(parsed.sizeRange).toBe("");
  });
});

describe("search input", () => {
  it("defaults the filters and caps the query", () => {
    const parsed = searchInput.parse({ q: "x".repeat(200) });
    expect(parsed.q).toHaveLength(80);
    expect(parsed).toMatchObject({ categoryIds: [], colors: [], statuses: [], places: [] });
  });
});
