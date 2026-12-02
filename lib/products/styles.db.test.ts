// 0.7.4 V1: the style, colorway and size writes against the dev database (spec §12.1, §12.2, §12.6). Rows are
// set up as the owner; the writes under test run through withCatalog as the app does.

import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  catalogAssignments,
  productCategories,
  productFootprints,
  productSizes,
  products,
  productStyles,
  stockMovements,
  stockReports,
  storeProducts,
  storeSizeStock,
} from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { assignProduct } from "@/lib/catalog/assign";
import { deleteCatalogProduct } from "@/lib/catalog/delete";
import { editableCatalogId } from "@/lib/catalog/owner";
import { updateCatalogProduct } from "@/lib/catalog/write";
import { dropCompanies, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { carryStyle } from "@/lib/products/carry";
import { catalogOf, dropStores, makeStore } from "@/lib/products/test-stores";

import type { ProductInput } from "./schemas";
import { addSizes, deleteSize, renameSize, reorderSizes, setSizeSku, sizeHasStockText } from "./sizes";
import { addColorway, addToStyle, createStyle, removeFromStyle, renameStyle, reorderColorways, setStyleNumber } from "./styles";
import { colorwayPrefill, styleProductIds } from "./styles-read";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** A standalone store's catalog with two categories and a product. */
async function catalogWith(label: string) {
  const store = await makeStore(label);
  const catalogId = await catalogOf(store);
  const [pants, shirts] = await db.insert(productCategories).values([{ catalogId, name: "Pants" }, { catalogId, name: "Shirts" }]).returning({ id: productCategories.id });
  const product = async (name: string, color: string, categoryId = pants.id) =>
    (await db.insert(products).values({ catalogId, categoryId, name, color }).returning({ id: products.id }))[0].id;
  return { store, catalogId, pants: pants.id, shirts: shirts.id, product };
}

const input = (categoryId: string, over: Partial<ProductInput> = {}): ProductInput => ({
  name: "Linen pant",
  styleNumber: null,
  brand: "Acme",
  categoryId,
  color: "Sand",
  sizeRange: null,
  status: "in_stock",
  swatch: null,
  texture: "solid",
  priceCents: null,
  overrides: { side_hung: null, face_out: null, folded: null },
  ...over,
});

const row = async (id: string) => (await db.select().from(products).where(eq(products.id, id)))[0];
const styles = async (catalogId: string) => db.select().from(productStyles).where(eq(productStyles.catalogId, catalogId));
const inStyle = async (styleId: string) =>
  (await db.select({ id: products.id, pos: products.colorwayPosition }).from(products).where(eq(products.styleId, styleId)).orderBy(asc(products.colorwayPosition))).map((r) => r.id);

describe("creating a style and adding colorways", () => {
  it("makes a style from an ungrouped product, once", async () => {
    const t = await catalogWith("sty-create");
    const a = await t.product("Linen pant", "Navy");
    const made = await createStyle(t.catalogId, a);
    expect(made.status).toBe("saved");
    const [style] = await styles(t.catalogId);
    expect(style).toMatchObject({ name: "Linen pant", version: 1, styleNumber: null });
    expect(await row(a)).toMatchObject({ styleId: style.id, colorwayPosition: 0 });
    expect(await createStyle(t.catalogId, a)).toEqual({ status: "conflict" });
    expect(await styles(t.catalogId)).toHaveLength(1);
  });

  it("makes a colorway from the source, creating the style on the first one", async () => {
    const t = await catalogWith("sty-colorway");
    const source = await t.product("Linen pant", "Navy");
    await db.insert(productFootprints).values({ catalogId: t.catalogId, productId: source, presentation: "folded", columns: 3, rows: 2 });
    const prefill = await colorwayPrefill(t.catalogId, source);
    expect(prefill).toEqual({ name: "Linen pant", brand: null, categoryId: t.pants, styleId: null, priceCents: null, overrides: { side_hung: null, face_out: null, folded: { columns: 3, rows: 2 } } });

    const out = await addColorway(t.catalogId, source, input(t.pants, { overrides: prefill!.overrides }));
    if (out.status !== "saved") throw new Error(out.status);
    const [style] = await styles(t.catalogId);
    expect(out.styleId).toBe(style.id);
    expect(await inStyle(style.id)).toEqual([source, out.id]);
    expect(await row(out.id)).toMatchObject({ color: "Sand", swatch: null, imagePath: null, categoryId: t.pants });
    expect((await db.select().from(productFootprints).where(eq(productFootprints.productId, out.id)))[0]).toMatchObject({ presentation: "folded", columns: 3, rows: 2 });

    const third = await addColorway(t.catalogId, out.id, input(t.pants, { color: "Black" }));
    if (third.status !== "saved") throw new Error(third.status);
    expect(await inStyle(style.id)).toEqual([source, out.id, third.id]);
    expect(await styles(t.catalogId)).toHaveLength(1);
  });

  it("writes the colorway's own price, and offers the source's price to prefill", async () => {
    const t = await catalogWith("sty-colorway-price");
    const [source] = await db.insert(products).values({ catalogId: t.catalogId, categoryId: t.pants, name: "Linen pant", color: "Navy", priceCents: 6450 }).returning({ id: products.id });
    expect((await colorwayPrefill(t.catalogId, source.id))?.priceCents).toBe(6450);
    const out = await addColorway(t.catalogId, source.id, input(t.pants, { priceCents: 5200 }));
    if (out.status !== "saved") throw new Error(out.status);
    expect((await row(out.id)).priceCents).toBe(5200);
  });

  it("refuses a colorway in another category and writes nothing, not even the style", async () => {
    const t = await catalogWith("sty-cat-add");
    const source = await t.product("Linen pant", "Navy");
    expect(await addColorway(t.catalogId, source, input(t.shirts))).toEqual({ status: "style-category" });
    expect(await styles(t.catalogId)).toEqual([]);
    expect((await row(source)).styleId).toBeNull();
    expect(await db.select().from(products).where(eq(products.catalogId, t.catalogId))).toHaveLength(1);
  });

  it("finds no source in another catalog", async () => {
    const a = await catalogWith("sty-x-a");
    const b = await catalogWith("sty-x-b");
    const other = await b.product("Theirs", "Navy");
    expect(await addColorway(a.catalogId, other, input(a.pants))).toEqual({ status: "not-found" });
    expect(await colorwayPrefill(a.catalogId, other)).toBeNull();
    expect(await createStyle(a.catalogId, other)).toEqual({ status: "conflict" });
    expect(await styles(b.catalogId)).toEqual([]);
  });

  it("joins an existing style only in its category", async () => {
    const t = await catalogWith("sty-join");
    const a = await t.product("Linen pant", "Navy");
    const b = await t.product("Linen pant", "Sand");
    const shirt = await t.product("Linen shirt", "Sand", t.shirts);
    const made = await createStyle(t.catalogId, a);
    if (made.status !== "saved") throw new Error(made.status);
    expect(await addToStyle(t.catalogId, shirt, made.styleId)).toEqual({ status: "style-category" });
    expect((await row(shirt)).styleId).toBeNull();
    expect(await addToStyle(t.catalogId, b, made.styleId)).toEqual({ status: "saved" });
    expect(await inStyle(made.styleId)).toEqual([a, b]);
    expect(await addToStyle(t.catalogId, b, made.styleId)).toEqual({ status: "conflict" });
  });
});

describe("the same-category rule on edits", () => {
  it("refuses changing a colorway's category while it shares a style, and allows it when it is alone", async () => {
    const t = await catalogWith("sty-cat-edit");
    const source = await t.product("Linen pant", "Navy");
    const added = await addColorway(t.catalogId, source, input(t.pants));
    if (added.status !== "saved") throw new Error(added.status);
    const before = await row(added.id);
    const edit = input(t.shirts, { color: "Sand", name: "Renamed" });
    expect(await updateCatalogProduct(t.catalogId, added.id, before.version, edit)).toEqual({ status: "style-category" });
    expect(await row(added.id)).toMatchObject({ categoryId: t.pants, name: "Linen pant", version: before.version });
    // Same category is fine.
    expect(await updateCatalogProduct(t.catalogId, added.id, before.version, input(t.pants, { name: "Renamed" }))).toEqual({ status: "saved" });
    // Once ungrouped it may move.
    await removeFromStyle(t.catalogId, added.id);
    expect(await updateCatalogProduct(t.catalogId, added.id, before.version + 1, edit)).toEqual({ status: "saved" });
  });
});

describe("renaming, numbering, ordering and ungrouping", () => {
  it("guards a rename by version, and keeps the style number unique per catalog in any case", async () => {
    const t = await catalogWith("sty-edit");
    const other = await catalogWith("sty-edit-other");
    const a = await t.product("A", "Navy");
    const b = await t.product("B", "Navy");
    const sa = await createStyle(t.catalogId, a);
    const sb = await createStyle(t.catalogId, b);
    if (sa.status !== "saved" || sb.status !== "saved") throw new Error("setup");
    expect(await renameStyle(t.catalogId, sa.styleId, 1, "Linen pant")).toEqual({ status: "saved" });
    expect(await renameStyle(t.catalogId, sa.styleId, 1, "Stale")).toEqual({ status: "conflict" });
    expect((await db.select().from(productStyles).where(eq(productStyles.id, sa.styleId)))[0]).toMatchObject({ name: "Linen pant", version: 2 });
    expect(await setStyleNumber(t.catalogId, sa.styleId, 2, "AB-4471")).toEqual({ status: "saved" });
    expect(await setStyleNumber(t.catalogId, sb.styleId, 1, "ab-4471")).toEqual({ status: "duplicate", field: "styleNumber" });
    expect(await setStyleNumber(other.catalogId, (await createStyle(other.catalogId, await other.product("D", "Navy")) as { styleId: string }).styleId, 1, "ab-4471")).toEqual({ status: "saved" });
    expect(await setStyleNumber(t.catalogId, sa.styleId, 3, null)).toEqual({ status: "saved" });
    // Another catalog's style is a miss, not a rename.
    const foreign = await createStyle(other.catalogId, await other.product("C", "Navy"));
    if (foreign.status !== "saved") throw new Error("setup");
    expect(await renameStyle(t.catalogId, foreign.styleId, 1, "Hijack")).toEqual({ status: "conflict" });
  });

  it("orders the colour dots, and only by exactly the style's own colorways", async () => {
    const t = await catalogWith("sty-order");
    const a = await t.product("Linen pant", "Navy");
    const b = (await addColorway(t.catalogId, a, input(t.pants, { color: "Sand" }))) as { id: string; styleId: string };
    const c = (await addColorway(t.catalogId, a, input(t.pants, { color: "Black" }))) as { id: string };
    expect(await reorderColorways(t.catalogId, b.styleId, [c.id, a, b.id])).toEqual({ status: "saved" });
    expect(await inStyle(b.styleId)).toEqual([c.id, a, b.id]);
    expect(await styleProductIds(t.catalogId, b.styleId)).toEqual([c.id, a, b.id]);
    expect(await reorderColorways(t.catalogId, b.styleId, [a, b.id])).toEqual({ status: "conflict" });
    expect(await reorderColorways(t.catalogId, b.styleId, [a, b.id, c.id, randomUUID()])).toEqual({ status: "conflict" });
    expect(await inStyle(b.styleId)).toEqual([c.id, a, b.id]);
  });

  it("removes from a style, and deletes the style with its last colorway", async () => {
    const t = await catalogWith("sty-remove");
    const a = await t.product("Linen pant", "Navy");
    const b = (await addColorway(t.catalogId, a, input(t.pants))) as { id: string; styleId: string };
    expect(await removeFromStyle(t.catalogId, b.id)).toEqual({ status: "saved" });
    expect(await row(b.id)).toMatchObject({ styleId: null, colorwayPosition: null });
    expect(await styles(t.catalogId)).toHaveLength(1);
    expect(await removeFromStyle(t.catalogId, a)).toEqual({ status: "saved" });
    expect(await styles(t.catalogId)).toEqual([]);
    expect(await removeFromStyle(t.catalogId, a)).toEqual({ status: "conflict" });
  });

  it("deletes the style when its last colorway is deleted, and keeps it while another remains", async () => {
    const t = await catalogWith("sty-delete");
    const a = await t.product("Linen pant", "Navy");
    const b = (await addColorway(t.catalogId, a, input(t.pants))) as { id: string; styleId: string };
    expect(await deleteCatalogProduct(t.catalogId, b.id, 1)).toMatchObject({ status: "saved" });
    expect(await styles(t.catalogId)).toHaveLength(1);
    expect(await deleteCatalogProduct(t.catalogId, a, (await row(a)).version)).toMatchObject({ status: "saved" });
    expect(await styles(t.catalogId)).toEqual([]);
  });
});

describe("sizes", () => {
  it("adds in order, renames, sets a SKU unique per catalog in any case, and reorders", async () => {
    const t = await catalogWith("siz-edit");
    const a = await t.product("Linen pant", "Navy");
    const b = await t.product("Linen pant", "Sand");
    const added = await addSizes(t.catalogId, a, [{ label: "30", sku: "SKU-30" }, { label: "32", sku: null }, { label: "34", sku: null }]);
    if (added.status !== "saved") throw new Error(added.status);
    const sizes = () => db.select().from(productSizes).where(eq(productSizes.productId, a)).orderBy(asc(productSizes.position));
    expect((await sizes()).map((s) => [s.label, s.position])).toEqual([["30", 0], ["32", 1], ["34", 2]]);
    expect(await addSizes(t.catalogId, a, [{ label: "36", sku: null }])).toMatchObject({ status: "saved" });
    expect((await sizes()).at(-1)).toMatchObject({ label: "36", position: 3 });

    expect(await addSizes(t.catalogId, a, [{ label: "32", sku: null }])).toEqual({ status: "duplicate", field: "label" });
    expect(await addSizes(t.catalogId, b, [{ label: "30", sku: "sku-30" }])).toEqual({ status: "duplicate", field: "sku" });
    expect(await renameSize(t.catalogId, added.ids[1], "32L")).toEqual({ status: "saved" });
    expect(await renameSize(t.catalogId, added.ids[1], "34")).toEqual({ status: "duplicate", field: "label" });
    expect(await setSizeSku(t.catalogId, added.ids[2], "SKU-30")).toEqual({ status: "duplicate", field: "sku" });
    expect(await setSizeSku(t.catalogId, added.ids[2], "SKU-34")).toEqual({ status: "saved" });
    expect(await setSizeSku(t.catalogId, added.ids[0], null)).toEqual({ status: "saved" });
    expect(await setSizeSku(t.catalogId, randomUUID(), "X")).toEqual({ status: "not-found" });

    const all = (await sizes()).map((s) => s.id);
    expect(await reorderSizes(t.catalogId, a, [...all].reverse())).toEqual({ status: "saved" });
    expect((await sizes()).map((s) => s.id)).toEqual([...all].reverse());
    expect(await reorderSizes(t.catalogId, a, all.slice(1))).toEqual({ status: "conflict" });
  });

  it("finds no colorway of another catalog, and no size to rename there", async () => {
    const a = await catalogWith("siz-x-a");
    const b = await catalogWith("siz-x-b");
    const theirs = await b.product("Theirs", "Navy");
    expect(await addSizes(a.catalogId, theirs, [{ label: "30", sku: null }])).toEqual({ status: "not-found" });
    const [size] = await db.insert(productSizes).values({ catalogId: b.catalogId, productId: theirs, label: "30" }).returning({ id: productSizes.id });
    expect(await renameSize(a.catalogId, size.id, "Hijack")).toEqual({ status: "not-found" });
    expect(await deleteSize(a.catalogId, size.id)).toEqual({ status: "not-found" });
  });

  it("deletes a size with no history, and refuses one with stock history", async () => {
    const t = await catalogWith("siz-delete");
    const a = await t.product("Linen pant", "Navy");
    await db.insert(storeProducts).values({ storeId: t.store, catalogId: t.catalogId, productId: a });
    const added = await addSizes(t.catalogId, a, [{ label: "30", sku: null }, { label: "32", sku: null }]);
    if (added.status !== "saved") throw new Error(added.status);
    const [free, used] = added.ids;
    await db.insert(storeSizeStock).values({ storeId: t.store, productId: a, sizeId: used, quantity: 4 });
    const [{ id: reportId }] = await db.insert(stockReports).values({ storeId: t.store, weekStart: "2026-11-23", fileName: "log.csv", submittedByName: "Jo" }).returning({ id: stockReports.id });
    await db.insert(stockMovements).values({ storeId: t.store, productId: a, sizeId: used, kind: "report", delta: 4, quantityAfter: 4, reportId, actorName: "Jo" });

    expect(await deleteSize(t.catalogId, used)).toEqual({ status: "has-stock", message: sizeHasStockText });
    expect(await db.select().from(productSizes).where(eq(productSizes.id, used))).toHaveLength(1);
    expect(await deleteSize(t.catalogId, free)).toEqual({ status: "saved" });
    // The colorway itself still goes, with its sizes, size stock and movements.
    expect(await deleteCatalogProduct(t.catalogId, a, 1)).toMatchObject({ status: "saved" });
    expect(await db.select().from(productSizes).where(eq(productSizes.productId, a))).toEqual([]);
    expect(await db.select().from(storeSizeStock).where(eq(storeSizeStock.sizeId, used))).toEqual([]);
  });
});

describe("a whole style in a company", () => {
  it("is carried in one write and assigned colorway by colorway", async () => {
    const co = await makeCompany("sty-co");
    const store = (await makeCompanyStore(co.id, null, "sty-co")).store;
    const other = (await makeCompanyStore(co.id, null, "sty-co-2")).store;
    const catalogId = await catalogOf(store);
    const [pants] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
    const first = (await db.insert(products).values({ catalogId, categoryId: pants.id, name: "Linen pant", color: "Navy" }).returning({ id: products.id }))[0].id;
    const second = (await addColorway(catalogId, first, input(pants.id, { color: "Sand" }))) as { id: string; styleId: string };
    const third = (await addColorway(catalogId, first, input(pants.id, { color: "Black" }))) as { id: string };
    const lone = (await db.insert(products).values({ catalogId, categoryId: pants.id, name: "Other", color: "Red" }).returning({ id: products.id }))[0].id;

    expect(await carryStyle(store, second.styleId)).toEqual({ status: "carried", count: 3, colorways: 3 });
    const carried = await db.select({ id: storeProducts.productId }).from(storeProducts).where(eq(storeProducts.storeId, store));
    expect(carried.map((r) => r.id).sort()).toEqual([first, second.id, third.id].sort());
    expect(await carryStyle(store, second.styleId)).toEqual({ status: "carried", count: 0, colorways: 3 });
    expect(await carryStyle(store, randomUUID())).toEqual({ status: "not-found" });

    const ids = await styleProductIds(catalogId, second.styleId);
    expect(ids).toEqual([first, second.id, third.id]);
    expect(await assignProduct(catalogId, { userId: co.ownerId, companyId: co.id, scope: "all" }, ids, { kind: "all" })).toEqual({ status: "assigned", assigned: 3 });
    expect(await db.select().from(catalogAssignments).where(eq(catalogAssignments.catalogId, catalogId))).toHaveLength(3);
    const there = await db.select({ id: storeProducts.productId }).from(storeProducts).where(and(eq(storeProducts.storeId, other)));
    expect(there.map((r) => r.id).sort()).toEqual([first, second.id, third.id].sort());
    expect(there.map((r) => r.id)).not.toContain(lone);
  });

  it("lets only the catalog owner write: store staff of a company store get no catalog, a standalone store its own", async () => {
    const co = await makeCompany("sty-owner");
    const store = (await makeCompanyStore(co.id, null, "sty-owner")).store;
    const catalogId = await catalogOf(store);
    expect(await editableCatalogId(store, null)).toBeNull();
    expect(await editableCatalogId(store, { id: co.id, switches: ["company.assign", "products.edit"] })).toBeNull();
    expect(await editableCatalogId(store, { id: randomUUID(), switches: ["company.catalog"] })).toBeNull();
    expect(await editableCatalogId(store, { id: co.id, switches: ["company.catalog"] })).toBe(catalogId);
    const alone = await makeStore("sty-owner-alone");
    expect(await editableCatalogId(alone, null)).toBe(await catalogOf(alone));
  });
});
