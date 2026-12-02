// The shared read model against the dev database (0.7.6 spec §4.3 steps 3 and 4).

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramVersions, planograms, storeProducts } from "@/db/schema";
import { publishAdjustment } from "@/lib/planograms/adjust-publish";
import { loadAdjustments } from "@/lib/planograms/adjust-queries";
import { setChange } from "@/lib/planograms/adjust-write";
import { openDraft, VAN } from "@/lib/planograms/test-adjust-flow";
import { dropStores } from "@/lib/products/test-stores";

import { sharedFloorProductIds, sharedPlanogram, sharedProductIds } from "./shared-view";
import { publishedWithId } from "./test-share";

afterAll(dropStores);

describe("sharedPlanogram", () => {
  it("shows the published version with names, scope and looks, nothing else", async () => {
    const s = await publishedWithId("sv-basic");
    await db.update(storeProducts).set({ status: "on_sale" }).where(eq(storeProducts.productId, s.f.productId));
    const view = await sharedPlanogram({ storeId: s.store, planogramId: s.planogramId });
    expect(view).toMatchObject({ storeName: "Test store sv-basic", fixtureName: "Front table 1", zoneName: null, version: 1, adjustedAt: null });
    expect(view?.scope.faces).toMatchObject([{ faceId: s.f.faceId, columns: 6, rows: 3 }]);
    expect(view?.entries).toMatchObject([{ productId: s.f.productId, col: 0, row: 0, colSpan: 2, rowSpan: 2 }]);
    expect(Object.keys(view?.looks[s.f.productId] ?? {}).sort()).toEqual(["categoryName", "colorWord", "imageKey", "swatch", "texture"]);
    expect(sharedProductIds(view!)).toEqual([s.f.productId]);
    expect(await sharedFloorProductIds({ storeId: s.store, planogramId: s.planogramId })).toEqual(sharedProductIds(view!));
    expect(JSON.stringify(view)).not.toContain(s.store);
  });

  it("applies a published Quick Adjust", async () => {
    const s = await publishedWithId("sv-adjust");
    const draft = await openDraft(s);
    expect(await setChange(s.store, s.f.fixtureId, draft.id, s.target, { kind: "replace", productId: s.slim }, null)).toEqual({ status: "saved" });
    const current = (await loadAdjustments(s.store, s.planogramId)).draft;
    expect(await publishAdjustment(s.store, s.f.fixtureId, draft.id, current?.version ?? 0, VAN)).toEqual({ status: "saved" });
    const view = await sharedPlanogram({ storeId: s.store, planogramId: s.planogramId });
    expect(view?.entries.map((e) => e.productId)).toEqual([s.slim]);
    expect(view?.adjustedAt).toEqual(expect.any(String));
    expect(Object.keys(view?.looks ?? {})).toEqual([s.slim]);
    expect(await sharedFloorProductIds({ storeId: s.store, planogramId: s.planogramId })).toEqual(sharedProductIds(view!));
  });

  it("is null with no published version", async () => {
    const s = await publishedWithId("sv-none");
    await db.update(planograms).set({ publishedVersion: null }).where(eq(planograms.id, s.planogramId));
    expect(await sharedPlanogram({ storeId: s.store, planogramId: s.planogramId })).toBeNull();
  });

  it("sharedFloorProductIds is null with no published version", async () => {
    const s = await publishedWithId("sv-ids-none");
    await db.update(planograms).set({ publishedVersion: null }).where(eq(planograms.id, s.planogramId));
    expect(await sharedFloorProductIds({ storeId: s.store, planogramId: s.planogramId })).toBeNull();
  });

  it("is null when the version row is gone", async () => {
    const s = await publishedWithId("sv-gone");
    await db.delete(planogramVersions).where(eq(planogramVersions.planogramId, s.planogramId));
    expect(await sharedPlanogram({ storeId: s.store, planogramId: s.planogramId })).toBeNull();
  });
});
