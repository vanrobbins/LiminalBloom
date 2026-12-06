// What a deleted store leaves behind (0.8.10 spec §4.5): images and rooms cleaned after commit, tries counted, and the sweep taking
// the oldest unclean records up to 10 tries. The Blob store and the Worker are replaced; the records are real.

import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { storeDeletions } from "@/db/schema";

const listImages = vi.fn<(prefix: string) => Promise<string[]>>();
const deleteImages = vi.fn<(paths: readonly string[]) => Promise<void>>();
vi.mock("@/lib/products/images", () => ({ listImages: (p: string) => listImages(p), deleteImages: (p: readonly string[]) => deleteImages(p), withoutSeedImages: (p: string[]) => p.filter((x) => !x.split("/").pop()!.startsWith("seed-")) }));

vi.mock("./purge-rooms", () => ({ purgeRooms: async () => true }));

import { cleanStoreLeftovers } from "./leftovers";
import { MAX_CLEANUP_TRIES, stuckStoreLeftovers, sweepStoreLeftovers } from "./sweep";

const made: string[] = [];
afterAll(async () => {
  if (made.length) await db.update(storeDeletions).set({ cleanupDoneAt: new Date() }).where(inArray(storeDeletions.id, made));
});
beforeEach(() => {
  listImages.mockReset().mockResolvedValue([]);
  deleteImages.mockReset().mockResolvedValue(undefined);
});

async function record(over: Partial<typeof storeDeletions.$inferInsert> = {}): Promise<string> {
  const [row] = await db
    .insert(storeDeletions)
    .values({ storeId: "gone_store", storeName: "Test leftovers", storeSlug: "t", catalogId: null, rooms: ["store:gone_store"], via: "store", deletedByName: "Sam", counts: { products: 0, planograms: 0, fixtures: 0, people: 0 }, ...over })
    .returning({ id: storeDeletions.id });
  made.push(row.id);
  return row.id;
}
const rowOf = async (id: string) => (await db.select().from(storeDeletions).where(eq(storeDeletions.id, id)))[0];

describe("cleanStoreLeftovers", () => {
  it("deletes the store's and its own catalog's images (never seed images), purges the rooms, and marks it done", async () => {
    const catalogId = "5f5f5f5f-0000-4000-8000-000000000001";
    listImages.mockImplementation(async (prefix) => (prefix.startsWith("stores/") ? ["stores/gone_store/overrides/a.png", "stores/gone_store/seed-x.png"] : [`catalogs/${catalogId}/products/b.png`]));
    const purge = vi.fn().mockResolvedValue(true);
    const id = await record({ catalogId });
    expect(await cleanStoreLeftovers(id, purge)).toBe(true);
    expect(listImages.mock.calls.map((c) => c[0])).toEqual(["stores/gone_store/", `catalogs/${catalogId}/`]);
    expect(deleteImages.mock.calls.map((c) => c[0])).toEqual([["stores/gone_store/overrides/a.png"], [`catalogs/${catalogId}/products/b.png`]]);
    expect(purge).toHaveBeenCalledWith(["store:gone_store"]);
    expect((await rowOf(id)).cleanupDoneAt).not.toBeNull();
  });

  it("clears only overrides/ of a company store, so company catalog images under stores/<id>/products stay", async () => {
    listImages.mockResolvedValue(["stores/gone_store/overrides/a.png", "stores/gone_store/products/old.png"]);
    const id = await record({ companyId: "co_gone" });
    expect(await cleanStoreLeftovers(id, vi.fn().mockResolvedValue(true))).toBe(true);
    expect(deleteImages.mock.calls.map((c) => c[0])).toEqual([["stores/gone_store/overrides/a.png"]]);
  });

  it("counts a try when the rooms are not purged, and again when Blob fails, and never throws", async () => {
    const id = await record();
    expect(await cleanStoreLeftovers(id, vi.fn().mockResolvedValue(false))).toBe(false);
    listImages.mockRejectedValue(new Error("blob down"));
    expect(await cleanStoreLeftovers(id, vi.fn().mockResolvedValue(true))).toBe(false);
    const row = await rowOf(id);
    expect(row.cleanupTries).toBe(2);
    expect(row.cleanupDoneAt).toBeNull();
  });

  it("leaves a clean record alone", async () => {
    const id = await record({ cleanupDoneAt: new Date() });
    const purge = vi.fn();
    expect(await cleanStoreLeftovers(id, purge)).toBe(true);
    expect(purge).not.toHaveBeenCalled();
  });
});

describe("sweepStoreLeftovers", () => {
  it("takes unclean records oldest first, skips ones past the try limit, and counts the stuck", async () => {
    const stuckBefore = await stuckStoreLeftovers();
    const old = await record({ createdAt: new Date("2000-01-01") });
    const newer = await record({ createdAt: new Date("2000-01-02") });
    const stuck = await record({ cleanupTries: MAX_CLEANUP_TRIES });
    expect(await stuckStoreLeftovers()).toBe(stuckBefore + 1);
    // Year-2000 dates put these first; the one-row limit proves the order. The stand-in Worker call says clean.
    expect(await sweepStoreLeftovers({ limit: 1 })).toEqual({ tried: 1, clean: 1 });
    expect((await rowOf(old)).cleanupDoneAt).not.toBeNull();
    expect((await rowOf(newer)).cleanupDoneAt).toBeNull();
    await sweepStoreLeftovers({ limit: 1 });
    expect((await rowOf(newer)).cleanupDoneAt).not.toBeNull();
    expect((await rowOf(stuck)).cleanupDoneAt).toBeNull();
  });
});
