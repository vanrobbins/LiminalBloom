// Another colorway of the target's own style comes first (0.7.4 spec §12.3), ahead of the colour tiers.

import { describe, expect, it } from "vitest";

import { FACE, entry } from "./test-adjust";
import { suggestReplacements, type Candidate, type SuggestTarget } from "./adjust-suggest";

const target = entry({ productId: "navy", col: 0, colSpan: 2, rowSpan: 2 });
const ask = (over: Partial<SuggestTarget> = {}): SuggestTarget => ({ entry: target, categoryId: "pants", color: "Navy", swatch: null, ...over });
const size = { columns: 2, rows: 2 };
const cand = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id,
  name: id,
  styleNumber: null,
  footprints: { side_hung: size, face_out: size, folded: size },
  categoryId: "pants",
  color: "Black",
  swatch: null,
  status: "in_stock",
  ...over,
});

describe("another colorway of the same style", () => {
  it("is offered first even when a colour match exists, and says why", () => {
    const found = suggestReplacements(ask({ styleId: "style-1" }), [target], [FACE], [cand("same-colour", { color: "Navy" }), cand("sibling", { styleId: "style-1", color: "Olive" })]);
    expect(found.map((s) => s.product.id)).toEqual(["sibling", "same-colour"]);
    expect(found[0].reason).toBe("Same style");
  });

  it("changes nothing for a target with no style", () => {
    const found = suggestReplacements(ask(), [target], [FACE], [cand("a", { styleId: "style-1" }), cand("b", { color: "Navy" })]);
    expect(found.map((s) => s.product.id)).toEqual(["b", "a"]);
  });

  it("still leaves out a sold out sibling", () => {
    const found = suggestReplacements(ask({ styleId: "style-1" }), [target], [FACE], [cand("sibling", { styleId: "style-1", status: "sold_out" }), cand("other")]);
    expect(found.map((s) => s.product.id)).toEqual(["other"]);
  });
});
