import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { readDraft, writeDraft, writeGone } from "./live-doc";
import type { DraftState, PlacementView } from "./types";

const placed = (n: number, over: Partial<PlacementView> = {}): PlacementView => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  productId: "00000000-0000-4000-8000-0000000000a1",
  faceId: "00000000-0000-4000-8000-0000000000f1",
  presentation: "side_hung",
  col: n,
  row: 0,
  colSpan: 2,
  rowSpan: 1,
  pieceCount: 1,
  version: 1,
  depth: 0,
  productName: "Pant",
  styleNumber: null,
  imageKey: null,
  categoryName: "Pants",
  ...over,
});
const draft = (v: number, ...tiles: PlacementView[]): DraftState => ({ planogramVersion: v, placements: tiles });

describe("live doc", () => {
  it("round trips a draft", () => {
    const doc = new Y.Doc();
    const d = draft(4, placed(1), placed(2, { brand: "Acme", texture: "denim" }));
    writeDraft(doc, d);
    expect(readDraft(doc)).toEqual({ kind: "draft", draft: d });
  });

  it("removes a placement the next draft no longer has", () => {
    const doc = new Y.Doc();
    writeDraft(doc, draft(4, placed(1), placed(2)));
    writeDraft(doc, draft(5, placed(2, { version: 2 })));
    expect(readDraft(doc)).toEqual({ kind: "draft", draft: draft(5, placed(2, { version: 2 })) });
  });

  it("reads junk and an empty doc as nothing", () => {
    const doc = new Y.Doc();
    expect(readDraft(doc)).toBeNull();
    writeDraft(doc, draft(4, placed(1)));
    (doc.getMap("draft").get("placements") as Y.Map<unknown>).set("x", { id: "nope" });
    expect(readDraft(doc)).toBeNull();
    const other = new Y.Doc();
    other.getMap("draft").set("planogramVersion", "seven");
    expect(readDraft(other)).toBeNull();
  });

  it("says gone after writeGone, and a later draft clears it", () => {
    const doc = new Y.Doc();
    writeDraft(doc, draft(4, placed(1)));
    writeGone(doc, 4);
    expect(readDraft(doc)).toEqual({ kind: "gone", version: 4 });
    writeDraft(doc, draft(5));
    expect(readDraft(doc)).toEqual({ kind: "draft", draft: draft(5) });
    expect(doc.getMap("draft").has("goneVersion")).toBe(false);
  });

  it("reads a gone without a valid version as nothing", () => {
    const doc = new Y.Doc();
    doc.getMap("draft").set("gone", true);
    expect(readDraft(doc)).toBeNull();
    doc.getMap("draft").set("goneVersion", "four");
    expect(readDraft(doc)).toBeNull();
  });
});
