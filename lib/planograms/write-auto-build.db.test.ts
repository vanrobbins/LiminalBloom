// Accepting and undoing an Auto-Build against the dev database (0.8.8 spec §8). One store; each test makes its own table.

import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { dropStores, makeStore, seedStoreFixtures } from "@/lib/products/test-stores";

import type { AcceptInput } from "./auto-build/input";
import { productFits } from "./draft-sources";
import { loadPlanogram } from "./queries";
import { sendForReview } from "./review";
import { addFixture, addProduct } from "./test-planograms";
import { saveChange, startDraft } from "./write";
import { applyAutoBuild, undoAutoBuild } from "./write-auto-build";

let store: string;
let category: string;
let sweater: string;
let tee: string;
let shirt: string;
let size: { colSpan: number; rowSpan: number };

beforeAll(async () => {
  store = await makeStore(`auto-build-write-${randomUUID().slice(0, 6)}`);
  const seed = await seedStoreFixtures(store);
  category = seed.categoryId;
  [sweater, tee, shirt] = [await addProduct(store, category, "Sweater"), await addProduct(store, category, "Tee"), await addProduct(store, category, "Shirt")];
  const fit = (await productFits(store, [tee])).get(tee)!.footprints.folded;
  size = { colSpan: fit.columns, rowSpan: fit.rows };
});
afterAll(dropStores);

const table = async () => {
  const f = await addFixture(store, { name: "Table", type: "table", faces: [{ side: "top", columns: 40, rows: 12 }] });
  return { fixtureId: f.fixtureId, faceId: f.faceIds.top! };
};
const at = (faceId: string, productId: string, col: number, row = 0) => ({ productId, faceId, presentation: "folded" as const, col, row, ...size, pieceCount: 1 });
const accept = (faceId: string, placements: ReturnType<typeof at>[], over: Partial<AcceptInput> = {}): AcceptInput => ({ mode: "fill", faceIds: [faceId], baseVersion: null, replaces: [], placements, ...over });
const rowsOf = async (fixtureId: string) => (await loadPlanogram(store, fixtureId)).draft?.placements ?? [];
const withDraft = async (t: { fixtureId: string; faceId: string }, cols: number[]) => {
  await startDraft(store, t.fixtureId, null);
  for (const col of cols) await saveChange(store, t.fixtureId, { kind: "add", productId: sweater, fields: { faceId: t.faceId, presentation: "folded", col, row: 0, ...size, pieceCount: 1 } });
  return (await loadPlanogram(store, t.fixtureId)).row!;
};

describe("applyAutoBuild", () => {
  it("Fill with no draft starts one, writes every row in one batch, and bumps the version once", async () => {
    const t = await table();
    const out = await applyAutoBuild(store, t.fixtureId, accept(t.faceId, [at(t.faceId, tee, 0), at(t.faceId, shirt, 8)]));
    expect(out).toMatchObject({ status: "saved", started: true, placed: 2, leftOut: [] });
    const { row, draft } = await loadPlanogram(store, t.fixtureId);
    expect(draft?.placements.map((p) => p.productId).sort()).toEqual([shirt, tee].sort());
    expect(row?.version).toBe(2);
    if (out.status === "saved") expect(out.undo).toMatchObject({ version: 2, removed: [] });
  });

  it("Fill drops a tile whose spot was taken since and writes the rest", async () => {
    const t = await table();
    await withDraft(t, [0]);
    const out = await applyAutoBuild(store, t.fixtureId, accept(t.faceId, [at(t.faceId, tee, 0), at(t.faceId, shirt, 10)]));
    expect(out).toMatchObject({ status: "saved", started: false, placed: 1, leftOut: [{ name: "Tee", reason: "Spot taken since" }] });
    expect((await rowsOf(t.fixtureId)).map((p) => p.productId).sort()).toEqual([shirt, sweater].sort());
  });

  it("Rearrange replaces the picked faces' rows, and Undo puts them back exactly", async () => {
    const t = await table();
    const before = await withDraft(t, [0, 6]);
    const old = await rowsOf(t.fixtureId);
    const out = await applyAutoBuild(store, t.fixtureId, accept(t.faceId, [at(t.faceId, tee, 2), at(t.faceId, shirt, 20)], { mode: "rearrange", replaces: old.map((p) => ({ id: p.id, version: p.version })) }));
    expect(out).toMatchObject({ status: "saved", placed: 2 });
    expect((await rowsOf(t.fixtureId)).map((p) => p.productId).sort()).toEqual([shirt, tee].sort());
    if (out.status !== "saved") return;
    expect(out.undo.removed).toHaveLength(2);
    expect(out.undo.version).toBe(before.version + 1);

    expect(await undoAutoBuild(store, t.fixtureId, out.undo)).toEqual({ status: "saved" });
    const back = await rowsOf(t.fixtureId);
    expect(back.map((p) => [p.productId, p.col, p.row, p.depth]).sort()).toEqual(old.map((p) => [p.productId, p.col, p.row, p.depth]).sort());
    // The token is spent: the version moved on.
    expect(await undoAutoBuild(store, t.fixtureId, out.undo)).toEqual({ status: "changed" });
  });

  it("Rearrange refuses when the faces changed (a version moved, or a draft that wasn't there), writing nothing", async () => {
    const t = await table();
    await withDraft(t, [0]);
    const old = await rowsOf(t.fixtureId);
    const stale = accept(t.faceId, [at(t.faceId, tee, 2)], { mode: "rearrange", replaces: old.map((p) => ({ id: p.id, version: p.version + 1 })) });
    expect(await applyAutoBuild(store, t.fixtureId, stale)).toEqual({ status: "faces-changed" });
    expect(await applyAutoBuild(store, t.fixtureId, { ...stale, replaces: null })).toEqual({ status: "faces-changed" });
    expect(await rowsOf(t.fixtureId)).toHaveLength(1);
    expect((await loadPlanogram(store, t.fixtureId)).row?.version).toBe(2);
  });

  it("refuses a draft waiting for review, writing nothing", async () => {
    const t = await table();
    const row = await withDraft(t, [0]);
    expect(await sendForReview(store, t.fixtureId, null, row.version, { id: null, name: "Jo" }, null)).toMatchObject({ status: "sent" });
    const out = await applyAutoBuild(store, t.fixtureId, accept(t.faceId, [at(t.faceId, tee, 10)]));
    expect(out).toMatchObject({ status: "in-review", by: "Jo" });
    expect(await rowsOf(t.fixtureId)).toHaveLength(1);
  });

  it("drops a product from another store (the real RLS lookup, not a mock) and writes nothing for it", async () => {
    const other = await makeStore(`auto-build-other-${randomUUID().slice(0, 6)}`);
    const foreign = await addProduct(other, (await seedStoreFixtures(other)).categoryId, "Foreign Tee");
    const t = await table();
    const out = await applyAutoBuild(store, t.fixtureId, accept(t.faceId, [at(t.faceId, foreign, 0), at(t.faceId, tee, 10)]));
    expect(out).toMatchObject({ status: "saved", placed: 1 });
    expect((await rowsOf(t.fixtureId)).map((p) => p.productId)).toEqual([tee]);
    const alone = await table();
    const refused = await applyAutoBuild(store, alone.fixtureId, accept(alone.faceId, [at(alone.faceId, foreign, 0)]));
    expect(refused.status).not.toBe("saved");
    expect(await rowsOf(alone.fixtureId)).toEqual([]);
  });

  it("refuses a forged span, and a face that was not picked", async () => {
    const t = await table();
    const forged = { ...at(t.faceId, tee, 0), colSpan: size.colSpan + 5 };
    expect(await applyAutoBuild(store, t.fixtureId, accept(t.faceId, [forged]))).toMatchObject({ status: "invalid" });
    expect(await applyAutoBuild(store, t.fixtureId, accept(t.faceId, [at(randomUUID(), tee, 0)]))).toMatchObject({ status: "invalid" });
    expect((await loadPlanogram(store, t.fixtureId)).draft).toBeNull();
  });

  it("lands alongside a save made at the same moment (the planogram guard alone tripping runs it again)", async () => {
    const t = await table();
    await withDraft(t, [0]);
    const [saved, applied] = await Promise.all([
      saveChange(store, t.fixtureId, { kind: "add", productId: sweater, fields: { faceId: t.faceId, presentation: "folded", col: 30, row: 6, ...size, pieceCount: 1 } }),
      applyAutoBuild(store, t.fixtureId, accept(t.faceId, [at(t.faceId, tee, 10)])),
    ]);
    expect(saved.status).toBe("saved");
    expect(applied.status).toBe("saved");
    expect(await rowsOf(t.fixtureId)).toHaveLength(3);
  });
});

describe("undoAutoBuild", () => {
  it("is refused after any other change, and refuses a forged token that asks for a row off the face", async () => {
    const t = await table();
    const out = await applyAutoBuild(store, t.fixtureId, accept(t.faceId, [at(t.faceId, tee, 0)]));
    if (out.status !== "saved") throw new Error(out.status);
    const bad = { ...out.undo, removed: [{ ...at(t.faceId, shirt, 39), depth: 0 }] };
    expect(await undoAutoBuild(store, t.fixtureId, bad)).toMatchObject({ status: "invalid" });
    await saveChange(store, t.fixtureId, { kind: "add", productId: sweater, fields: { faceId: t.faceId, presentation: "folded", col: 20, row: 0, ...size, pieceCount: 1 } });
    expect(await undoAutoBuild(store, t.fixtureId, out.undo)).toEqual({ status: "changed" });
    expect(await rowsOf(t.fixtureId)).toHaveLength(2);
  });
});
