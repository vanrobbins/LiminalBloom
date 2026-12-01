import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@vercel/blob", () => ({ BlobNotFoundError: class extends Error {}, del: vi.fn(), get: vi.fn(), head: vi.fn(), list: vi.fn(), put: vi.fn() }));

import { del, list } from "@vercel/blob";

import { deleteStoreImagesQuietly, withoutSeedImages } from "./images";

describe("withoutSeedImages", () => {
  it("drops shared seed images", () => {
    expect(withoutSeedImages(["stores/s/products/seed-0123456789abcdef.svg"])).toEqual([]);
  });

  it("keeps uploaded images", () => {
    const upload = "stores/s/products/6f1c2d3e-0000-4000-8000-000000000000-1a2b3c4d.webp";
    expect(withoutSeedImages([upload])).toEqual([upload]);
  });

  it("keeps a path where seed- is only in a directory", () => {
    const path = "stores/seed-shop/products/a-1a2b3c4d.webp";
    expect(withoutSeedImages([path])).toEqual([path]);
  });
});

describe("deleteStoreImagesQuietly", () => {
  beforeEach(() => {
    vi.mocked(list).mockReset().mockImplementation((async ({ prefix }: { prefix: string }) => ({ blobs: [{ pathname: `${prefix}a-1.webp` }, { pathname: `${prefix}seed-0123456789abcdef.svg` }], hasMore: false })) as never);
    vi.mocked(del).mockReset().mockResolvedValue(undefined as never);
  });

  const deleted = () => vi.mocked(del).mock.calls.flatMap((call) => call[0] as string[]);

  it("a standalone store loses its own prefix and its catalog's, but not the seed images", async () => {
    await deleteStoreImagesQuietly("s1", "c1");
    expect(deleted()).toEqual(["stores/s1/a-1.webp", "catalogs/c1/a-1.webp"]);
  });

  it("a company store loses only its own prefix", async () => {
    await deleteStoreImagesQuietly("s1", null);
    expect(deleted()).toEqual(["stores/s1/a-1.webp"]);
  });
});
