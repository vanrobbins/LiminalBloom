// 0.7.3 C6: a company store's own image for a carried product (spec §4.1, §5), and Stop carrying taking it away.

import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { products, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { EVERYTHING, guardFor, memberWith } from "@/lib/access/test-guard";
import { companyStoreWithPlanogram } from "@/lib/catalog/test-catalog";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import * as currentMember from "@/lib/current-member";
import * as images from "@/lib/products/images";
import { dropStores, makeStore, seedStoreFixtures } from "@/lib/products/test-stores";

import { stopCarryingProduct } from "./carry-actions";
import { setProductImage } from "@/lib/products/write";

import { clearStoreImage, uploadProductImage, uploadStoreImage } from "./image-actions";

vi.mock("@/lib/current-member");
vi.mock("@/lib/products/images", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/products/images")>();
  return { ...actual, putImage: vi.fn(async () => {}), deleteImagesQuietly: vi.fn(async () => {}) };
});

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

beforeEach(() => vi.clearAllMocks());

const jpeg = () => {
  const form = new FormData();
  form.append("image", new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46])], "a.jpg", { type: "image/jpeg" }));
  return form;
};
const overrideOf = async (store: string, productId: string) =>
  (await db.select({ o: storeProducts.imageOverride }).from(storeProducts).where(and(eq(storeProducts.storeId, store), eq(storeProducts.productId, productId))))[0]?.o ?? null;

async function companyStore(label: string) {
  const { id: companyId } = await makeCompany(label);
  const s = await companyStoreWithPlanogram(companyId, null, label);
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => memberWith(s.store, EVERYTHING.switches)));
  return s;
}

describe("the store's own image", () => {
  it("sets the override under the store's overrides folder and leaves the product's image alone", async () => {
    const s = await companyStore("c6-img-set");
    const out = await uploadStoreImage(s.f.productId, jpeg());
    expect(out.status).toBe("saved");
    const path = await overrideOf(s.store, s.f.productId);
    expect(path).toMatch(new RegExp(`^stores/${s.store}/overrides/${s.f.productId}-[0-9a-f]{8}\\.jpg$`));
    expect(vi.mocked(images.putImage)).toHaveBeenCalledWith(path, expect.anything(), "image/jpeg");
    expect((await db.select().from(products).where(eq(products.id, s.f.productId)))[0].imagePath).toBeNull();
  });

  it("replacing it deletes the old file; clearing deletes the file and returns to the company image", async () => {
    const s = await companyStore("c6-img-clear");
    await uploadStoreImage(s.f.productId, jpeg());
    const first = await overrideOf(s.store, s.f.productId);
    await uploadStoreImage(s.f.productId, jpeg());
    expect(vi.mocked(images.deleteImagesQuietly)).toHaveBeenLastCalledWith([first]);
    const second = await overrideOf(s.store, s.f.productId);
    expect(await clearStoreImage(s.f.productId)).toEqual({ status: "saved", imageKey: "" });
    expect(await overrideOf(s.store, s.f.productId)).toBeNull();
    expect(vi.mocked(images.deleteImagesQuietly)).toHaveBeenLastCalledWith([second]);
  });

  it("Stop carrying deletes the override file with the carried row", async () => {
    const s = await companyStore("c6-img-stop");
    await uploadStoreImage(s.f.productId, jpeg());
    const path = await overrideOf(s.store, s.f.productId);
    expect(await stopCarryingProduct(s.f.productId)).toEqual({ status: "saved", assignedBy: null });
    expect(vi.mocked(images.deleteImagesQuietly)).toHaveBeenLastCalledWith([path]);
  });

  it("refuses a product this store does not carry, and a standalone store", async () => {
    const s = await companyStore("c6-img-no");
    expect((await uploadStoreImage("00000000-0000-4000-8000-000000000000", jpeg())).status).toBe("error");
    expect(vi.mocked(images.deleteImagesQuietly)).toHaveBeenCalled();
    const standalone = await makeStore(`c6-img-standalone-${Date.now()}`);
    const f = await seedStoreFixtures(standalone);
    vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => memberWith(standalone, EVERYTHING.switches)));
    expect((await uploadStoreImage(f.productId, jpeg())).status).toBe("error");
    expect(await overrideOf(standalone, f.productId)).toBeNull();
    expect(s.store).not.toBe(standalone);
  });
});

// The product's own image is the company's definition (0.7.3 spec §3): from a store, only a company.catalog holder changes it.
describe("a company product's image from a store", () => {
  const asMember = (store: string, companyId: string, companySwitches: ("company.catalog" | "company.assign")[]) => {
    const member = { ...memberWith(store, EVERYTHING.switches), company: { id: companyId, name: "Test company", role: "corporate_admin" as const, regionId: null, regionName: null, switches: companySwitches } };
    vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => member));
  };
  const imageOf = async (productId: string) => (await db.select({ p: products.imagePath }).from(products).where(eq(products.id, productId)))[0]?.p ?? null;

  it("refuses a store-only products.edit holder with Set by {company}. and leaves the image alone", async () => {
    const { id: companyId } = await makeCompany("hi1-refused");
    const s = await companyStoreWithPlanogram(companyId, null, "hi1-refused");
    asMember(s.store, companyId, []);
    const out = await uploadProductImage(s.f.productId, jpeg());
    expect(out).toEqual({ status: "error", message: "Set by Test company hi1-refused." });
    expect(await imageOf(s.f.productId)).toBeNull();
    expect(vi.mocked(images.putImage)).not.toHaveBeenCalled();
  });

  it("a company.catalog holder's upload lands under the company catalog and updates the product", async () => {
    const { id: companyId } = await makeCompany("hi1-allowed");
    const s = await companyStoreWithPlanogram(companyId, null, "hi1-allowed");
    asMember(s.store, companyId, ["company.catalog"]);
    const out = await uploadProductImage(s.f.productId, jpeg());
    expect(out.status).toBe("saved");
    expect(await imageOf(s.f.productId)).toMatch(new RegExp(`^catalogs/${s.catalogId}/products/${s.f.productId}-[0-9a-f]{8}\.jpg$`));
  });

  it("setProductImage itself refuses a company store, so a forgotten check cannot change the image", async () => {
    const { id: companyId } = await makeCompany("hi1-direct");
    const s = await companyStoreWithPlanogram(companyId, null, "hi1-direct");
    expect((await setProductImage(s.store, s.f.productId, "catalogs/x/y.jpg")).status).toBe("set-by-company");
    expect(await imageOf(s.f.productId)).toBeNull();
  });
});
