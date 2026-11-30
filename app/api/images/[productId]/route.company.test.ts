// The image route for /company/catalog (`?company=`, 0.7.3 spec §5): the catalog is the session's company's, read
// through withCatalog, so a product of another company is the same 404 as a missing one. The flag names no catalog.

import { randomUUID } from "node:crypto";

import { inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { products } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { catalogOf, dropStores, seedStoreFixtures } from "@/lib/products/test-stores";

const member = vi.hoisted(() => ({ current: { kind: "signed-out" } as Record<string, unknown> }));
const blob = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/lib/current-member", () => ({ getCurrentMember: async () => member.current }));
vi.mock("@/lib/products/images", () => ({ getImage: blob.get }));

const { GET } = await import("./route");

const call = (productId: string, query = "?company=1") =>
  GET(new Request(`http://localhost/api/images/${productId}${query}`), { params: Promise.resolve({ productId }) });

const madeStores: string[] = [];
afterAll(async () => {
  if (madeStores.length) await db.delete(organization).where(inArray(organization.id, madeStores));
  await dropStores();
  await dropCompanies();
  await dropPeople();
});
beforeEach(() => {
  blob.get.mockReset();
  blob.get.mockResolvedValue({ statusCode: 200, stream: new Blob(["img"]).stream(), blob: { contentType: "image/webp", etag: '"e1"' } });
});

/** A company with one store and a product of its catalog that has an image, carried by nobody. */
async function company(label: string) {
  const owner = await makeBareAccount(`${label}-owner`);
  const c = await makeCompany(label, owner);
  const store = (await makeCompanyStore(c.id, null, `${label}-1`)).store;
  const f = await seedStoreFixtures(store);
  const catalogId = await catalogOf(store);
  const id = randomUUID();
  await db.insert(products).values({ id, catalogId, name: `Tee ${label}`, categoryId: f.categoryId, color: "Black", imagePath: `catalogs/${catalogId}/products/${id}-ab.webp` });
  return { companyId: c.id, store, productId: id, path: `catalogs/${catalogId}/products/${id}-ab.webp` };
}

describe("GET /api/images/[productId]?company=", { timeout: 60_000 }, () => {
  it("serves the company's own product image, even one no store carries", async () => {
    const mine = await company("img-co");
    member.current = { kind: "member", activeStoreId: mine.store, company: { id: mine.companyId } };
    const response = await call(mine.productId);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-cache");
    expect(response.headers.get("content-security-policy")).toBe("sandbox");
    expect(blob.get).toHaveBeenCalledWith(mine.path, undefined);
  });

  it("is 404 for another company's product, the same as a missing one, never touching Blob", async () => {
    const mine = await company("img-co-a");
    const theirs = await company("img-co-b");
    member.current = { kind: "member", activeStoreId: mine.store, company: { id: mine.companyId } };
    const foreign = await call(theirs.productId);
    const missing = await call(randomUUID());
    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(blob.get).not.toHaveBeenCalled();
  });

  it("is 404 for a person with no company role, and 401 when signed out", async () => {
    const mine = await company("img-co-c");
    member.current = { kind: "member", activeStoreId: mine.store, company: null };
    expect((await call(mine.productId)).status).toBe(404);
    member.current = { kind: "signed-out" };
    expect((await call(mine.productId)).status).toBe(401);
    expect(blob.get).not.toHaveBeenCalled();
  });
});
