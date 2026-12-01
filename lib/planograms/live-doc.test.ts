import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { readDraft, readReview, writeDraft, writeGone, writeReview } from "./live-doc";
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
    doc.getMap("drafts").set("v4", { kind: "draft", draft: { planogramVersion: 4, placements: [{ id: "nope" }] } });
    expect(readDraft(doc)).toBeNull();
    doc.getMap("drafts").set("v5", "seven");
    doc.getMap("drafts").set("nonsense", { kind: "gone" });
    expect(readDraft(doc)).toBeNull();
  });

  it("does not let a junk high key hide a valid lower one", () => {
    const doc = new Y.Doc();
    writeDraft(doc, draft(4, placed(1)));
    doc.getMap("drafts").set("v9", { kind: "draft", draft: { planogramVersion: 9, placements: "x" } });
    doc.getMap("drafts").set("v8", { kind: "draft", draft: draft(7) });
    expect(readDraft(doc)).toEqual({ kind: "draft", draft: draft(4, placed(1)) });
  });

  it("says gone after writeGone, and a later draft supersedes it", () => {
    const doc = new Y.Doc();
    writeDraft(doc, draft(4, placed(1)));
    writeGone(doc, 4);
    expect(readDraft(doc)).toEqual({ kind: "gone", version: 4 });
    writeDraft(doc, draft(5));
    expect(readDraft(doc)).toEqual({ kind: "draft", draft: draft(5) });
    expect([...doc.getMap("drafts").keys()]).toEqual(["v5"]);
  });

  it("keeps a newer draft over a stale gone, and a newer gone over an older draft", () => {
    const doc = new Y.Doc();
    writeDraft(doc, draft(6, placed(1)));
    writeGone(doc, 4);
    expect(readDraft(doc)).toEqual({ kind: "draft", draft: draft(6, placed(1)) });
    writeGone(doc, 6);
    expect(readDraft(doc)).toEqual({ kind: "gone", version: 6 });
  });

  it("two devices writing different versions without syncing end with one whole draft, not a mix", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    const da = draft(5, placed(1, { col: 1 }), placed(2));
    const db = draft(6, placed(3), placed(4, { brand: "Acme" }));
    writeDraft(a, da);
    writeDraft(b, db);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(readDraft(a)).toEqual({ kind: "draft", draft: db });
    expect(readDraft(b)).toEqual({ kind: "draft", draft: db });
  });
});

describe("review marker", () => {
  it("round trips and clears", () => {
    const doc = new Y.Doc();
    expect(readReview(doc)).toBeNull();
    writeReview(doc, { state: "waiting", by: "Jo" });
    expect(readReview(doc)).toEqual({ state: "waiting", by: "Jo" });
    writeReview(doc, null);
    expect(readReview(doc)).toBeNull();
  });

  it("is kept apart from the drafts map and reaches a peer", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    writeDraft(a, draft(2, placed(1)));
    writeReview(a, { state: "waiting", by: "Jo" });
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(readReview(b)).toEqual({ state: "waiting", by: "Jo" });
    expect(readDraft(b)).toEqual({ kind: "draft", draft: draft(2, placed(1)) });
    expect([...b.getMap("drafts").keys()]).toEqual(["v2"]);
  });

  it("ignores a junk value", () => {
    const doc = new Y.Doc();
    doc.getMap("meta").set("review", { state: "approved", by: 3 });
    expect(readReview(doc)).toBeNull();
    doc.getMap("meta").set("review", "waiting");
    expect(readReview(doc)).toBeNull();
  });
});
