import { describe, expect, it } from "vitest";

import type { PlanogramFace } from "../types";
import { facesChanged, liveProposal, sameReplaced, visibleBase, type BaseRow } from "./overlay";
import type { Proposal, ProposedPlacement } from "./types";

const face = (faceId: string): PlanogramFace => ({ faceId, fixtureId: "fx", fixtureName: "Set", fixtureType: "table", side: "top", setSide: null, label: faceId, columns: 12, rows: 8 });
const faces = [face("F1"), face("F2")];
const placed = (key: string, col: number, faceId = "F1"): ProposedPlacement => ({ key, productId: key, faceId, presentation: "folded", col, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 1 });
const baseRow = (id: string, faceId: string, col: number, version = 1): BaseRow => ({ id, faceId, productName: `Old ${id}`, col, row: 0, colSpan: 2, rowSpan: 2, version });
const proposal = (over: Partial<Proposal> = {}): Proposal => ({ requestId: "r", mode: "fill", faceIds: ["F1"], baseVersion: 1, replaces: [], placements: [placed("a", 0), placed("b", 4)], leftOut: [], unmatched: 0, note: null, ...over });

describe("visibleBase", () => {
  const base = [baseRow("x", "F1", 0), baseRow("y", "F2", 0)];
  it("keeps every base tile in Fill", () => expect(visibleBase(proposal(), base)).toHaveLength(2));
  it("hides the picked faces' base tiles in Rearrange", () => expect(visibleBase(proposal({ mode: "rearrange" }), base).map((b) => b.id)).toEqual(["y"]));
});

describe("liveProposal", () => {
  const name = (id: string) => id;
  it("shows everything when nothing changed", () => {
    const live = liveProposal(proposal(), new Set(), [baseRow("x", "F2", 0)], faces, name);
    expect(live.placements.map((p) => p.key)).toEqual(["a", "b"]);
    expect(live.taken.size).toBe(0);
  });
  it("drops what the person left out", () => {
    expect(liveProposal(proposal(), new Set(["a"]), [], faces, name).placements.map((p) => p.key)).toEqual(["b"]);
  });
  it("marks a tile Spot taken since when a peer's tile lands on it (Fill)", () => {
    const live = liveProposal(proposal(), new Set(), [baseRow("peer", "F1", 3)], faces, name);
    expect(live.placements.map((p) => p.key)).toEqual(["a"]);
    expect([...live.taken]).toEqual([["b", "Spot taken since"]]);
  });
  it("hanging on hanging reads Blocked by the product, and Spot taken since in a recheck", () => {
    const hung = (key: string): ProposedPlacement => ({ ...placed(key, 0), presentation: "side_hung" });
    const rack: PlanogramFace = { ...face("F1"), fixtureType: "frame_rack" };
    const peer = { ...baseRow("peer", "F1", 0), presentation: "side_hung" as const };
    const live = liveProposal(proposal({ placements: [hung("a")] }), new Set(), [peer], [rack], name);
    expect([...live.taken]).toEqual([["a", "Spot taken since"]]);
  });
  it("in Rearrange, treats the picked faces as empty but flags a changed face", () => {
    const rearrange = proposal({ mode: "rearrange", replaces: [{ id: "x", version: 1 }] });
    const same = liveProposal(rearrange, new Set(), [baseRow("x", "F1", 0)], faces, name);
    expect(same.placements).toHaveLength(2);
    expect(same.facesChanged).toBe(false);
    const changed = liveProposal(rearrange, new Set(), [baseRow("x", "F1", 0, 2)], faces, name);
    expect(changed.facesChanged).toBe(true);
  });
});

describe("facesChanged", () => {
  const rearrange = proposal({ mode: "rearrange", replaces: [{ id: "x", version: 1 }, { id: "y", version: 3 }] });
  it("is false for the same rows at the same versions in any order", () => {
    expect(facesChanged(rearrange, [baseRow("y", "F1", 4, 3), baseRow("x", "F1", 0, 1)])).toBe(false);
  });
  it("is true for a version moved, a row gone or a row landed; never in Fill", () => {
    expect(facesChanged(rearrange, [baseRow("x", "F1", 0, 1)])).toBe(true);
    expect(facesChanged(rearrange, [baseRow("x", "F1", 0, 1), baseRow("y", "F1", 4, 3), baseRow("z", "F1", 8)])).toBe(true);
    expect(facesChanged(proposal(), [baseRow("z", "F1", 8)])).toBe(false);
  });
  it("a Rearrange made with no draft is changed once a peer has started one", () => {
    const none = proposal({ mode: "rearrange", replaces: null });
    expect(facesChanged(none, [])).toBe(false);
    expect(facesChanged(none, [baseRow("x", "F1", 0)], true)).toBe(true);
  });
  it("sameReplaced compares ids and versions", () => {
    expect(sameReplaced([{ id: "a", version: 1 }], [{ id: "a", version: 2 }])).toBe(false);
  });
});
