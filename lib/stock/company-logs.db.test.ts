// The company side of S8 against the dev database (0.7.4 spec §5.5, §6): Weekly logs lists last week's current log per
// store (a regional manager: their region's stores only), and the send preview counts only carriers, names the rest and
// refuses what a send refuses. Nothing is mocked.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { productCategories, productSizes, products, storeProducts, storeProfiles, volumeGroups } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { assignCompanyRole, dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "@/lib/companies/test-companies";
import { catalogOf, dropStores } from "@/lib/products/test-stores";
import { DEFAULT_TIMEZONE } from "@/lib/time/zones";

import { submitStockLog } from "./report";
import { previewSend } from "./send-preview";
import type { SendActor } from "./send-target";
import { addDays, lastFullWeek } from "./week";
import { companyLogLines, weeklyLogs } from "./weekly-logs";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** North (n1 High, n2 none) and South (s1 High). P is carried by n1 and s1; a size 30 exists on P. */
async function setup(label: string) {
  const owner = await makeBareAccount(`${label}-owner`);
  const company = await makeCompany(label, owner);
  const north = await makeRegion(company.id, "North");
  const south = await makeRegion(company.id, "South");
  const [high] = await db.insert(volumeGroups).values({ companyId: company.id, name: "High" }).returning({ id: volumeGroups.id });
  const store = async (name: string, region: string, group: string | null) => {
    const s = (await makeCompanyStore(company.id, region, `${label}-${name}`)).store;
    if (group) await db.update(storeProfiles).set({ volumeGroupId: group }).where(eq(storeProfiles.storeId, s));
    return s;
  };
  const n1 = await store("n1", north, high.id);
  const n2 = await store("n2", north, null);
  const s1 = await store("s1", south, high.id);
  const catalogId = await catalogOf(n1);
  const [category] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
  const [P] = await db.insert(products).values({ catalogId, categoryId: category.id, name: "Pant", color: "Navy" }).returning({ id: products.id });
  for (const s of [n1, s1]) await db.insert(storeProducts).values({ storeId: s, catalogId, productId: P.id });
  const rm = await makeBareAccount(`${label}-rm`);
  await assignCompanyRole(company.id, rm, "regional_manager", north);
  const ana: SendActor = { userId: owner, name: "Ana", companyId: company.id, scope: "all" };
  const bo: SendActor = { userId: rm, name: "Bo", companyId: company.id, scope: "region" };
  return { company, north, south, high: high.id, n1, n2, s1, catalogId, P: P.id, ana, bo };
}

describe("weekly logs", { timeout: 90_000 }, () => {
  it("lists every store with last week's current log and nothing for a store with none", async () => {
    const c = await setup("wl-all");
    const week = lastFullWeek(DEFAULT_TIMEZONE);
    await submitStockLog(c.n1, { userId: c.ana.userId, name: "Jo" }, { week, fileName: "a.csv", columns: { product: "Style", onHand: "On hand", sold: "Sold" }, skipped: 0, lines: [{ productId: c.P, sizeId: null, onHand: 5, sold: 7 }] });
    const rows = await weeklyLogs(c.company.id, null, week);
    expect(rows.map((r) => [r.storeName.replace(/^.*-/, ""), r.regionName, r.sent?.by ?? null, r.sent?.sold ?? null])).toEqual([
      ["n1", "North", "Jo", 7],
      ["n2", "North", null, null],
      ["s1", "South", null, null],
    ]);
  });

  it("a regional manager's read is their region's stores; no region reads nothing", async () => {
    const c = await setup("wl-rm");
    expect((await weeklyLogs(c.company.id, c.north, lastFullWeek(DEFAULT_TIMEZONE))).map((r) => r.regionName)).toEqual(["North", "North"]);
    expect(await weeklyLogs(c.company.id, "", lastFullWeek(DEFAULT_TIMEZONE))).toEqual([]);
  });
});

describe("weekly log lines", { timeout: 90_000 }, () => {
  const submit = (store: string, actor: string, week: string, onHand: number, productId: string) =>
    submitStockLog(store, { userId: actor, name: "Jo" }, { week, fileName: "a.csv", columns: { product: "Style", onHand: "On hand", sold: "Sold" }, skipped: 0, lines: [{ productId, sizeId: null, onHand, sold: 1 }] });

  it("picks the report of the week asked for, and returns its id", async () => {
    const c = await setup("wl-week");
    const last = lastFullWeek(DEFAULT_TIMEZONE);
    const before = addDays(last, -7);
    await submit(c.n1, c.ana.userId, last, 5, c.P);
    await submit(c.n1, c.ana.userId, before, 9, c.P);
    const now = (await weeklyLogs(c.company.id, null, last)).find((r) => r.storeId === c.n1);
    const prev = (await weeklyLogs(c.company.id, null, before)).find((r) => r.storeId === c.n1);
    expect(now?.sent?.reportId).toBeTruthy();
    expect(prev?.sent?.reportId).toBeTruthy();
    expect(now?.sent?.reportId).not.toBe(prev?.sent?.reportId);
    expect((await weeklyLogs(c.company.id, null, addDays(last, -14))).every((r) => r.sent === null)).toBe(true);
    const lines = await companyLogLines(c.company.id, null, c.n1, prev!.sent!.reportId);
    expect(lines?.lines.map((l) => [l.name, l.onHand])).toEqual([["Pant", 9]]);
  });

  it("reads the lines of a store in the company, and a regional manager only their own region", async () => {
    const c = await setup("wl-scope");
    const week = lastFullWeek(DEFAULT_TIMEZONE);
    await submit(c.n1, c.ana.userId, week, 5, c.P);
    await submit(c.s1, c.ana.userId, week, 8, c.P);
    const rows = await weeklyLogs(c.company.id, null, week);
    const id = (store: string) => rows.find((r) => r.storeId === store)!.sent!.reportId;
    expect((await companyLogLines(c.company.id, c.north, c.n1, id(c.n1)))?.lines).toHaveLength(1);
    expect(await companyLogLines(c.company.id, c.north, c.s1, id(c.s1))).toBeNull();
    expect((await companyLogLines(c.company.id, c.south, c.s1, id(c.s1)))?.lines).toHaveLength(1);
    expect(await companyLogLines(c.company.id, "", c.n1, id(c.n1))).toBeNull();
  });

  it("a search for _ or % is those characters, not a wildcard", async () => {
    const c = await setup("wl-like");
    const week = lastFullWeek(DEFAULT_TIMEZONE);
    await submit(c.n1, c.ana.userId, week, 5, c.P);
    const id = (await weeklyLogs(c.company.id, null, week)).find((r) => r.storeId === c.n1)!.sent!.reportId;
    expect((await companyLogLines(c.company.id, null, c.n1, id, { query: "Pan" }))?.lines).toHaveLength(1);
    for (const query of ["P_nt", "_", "%", "P%t"]) expect((await companyLogLines(c.company.id, null, c.n1, id, { query }))?.lines).toEqual([]);
  });

  it("is not found for a report of another store, another company or a store outside the company", async () => {
    const a = await setup("wl-a");
    const b = await setup("wl-b");
    const week = lastFullWeek(DEFAULT_TIMEZONE);
    await submit(a.n1, a.ana.userId, week, 5, a.P);
    await submit(b.n1, b.ana.userId, week, 6, b.P);
    const idA = (await weeklyLogs(a.company.id, null, week)).find((r) => r.storeId === a.n1)!.sent!.reportId;
    expect(await companyLogLines(a.company.id, null, a.s1, idA)).toBeNull();
    expect(await companyLogLines(b.company.id, null, a.n1, idA)).toBeNull();
    expect(await companyLogLines(b.company.id, null, b.n1, idA)).toBeNull();
    expect(await companyLogLines(a.company.id, null, a.n1, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});

describe("send preview",{ timeout: 90_000 }, () => {
  it("counts carriers per volume group, names the others and lists the sizes", async () => {
    const c = await setup("pv-all");
    await db.insert(productSizes).values({ catalogId: c.catalogId, productId: c.P, label: "30" });
    const out = await previewSend(c.catalogId, c.ana, c.P, { kind: "all" });
    expect(out).toMatchObject({ status: "ok", targetName: "All stores", sizes: [{ label: "30" }] });
    if (out.status !== "ok") return;
    expect(out.groups.map((g) => [g.name, g.carry, g.skippedNames.length])).toEqual([["High", 2, 0], ["No volume group", 0, 1]]);
    const north = await previewSend(c.catalogId, c.ana, c.P, { kind: "region", regionId: c.north });
    expect(north.status === "ok" && north.groups.map((g) => [g.name, g.carry, g.skippedNames.length])).toEqual([["High", 1, 0], ["No volume group", 0, 1]]);
  });

  it("applies a send's scope: a regional manager previews their region only", async () => {
    const c = await setup("pv-rm");
    expect(await previewSend(c.catalogId, c.bo, c.P, { kind: "region", regionId: c.north })).toMatchObject({ status: "ok" });
    expect(await previewSend(c.catalogId, c.bo, c.P, { kind: "region", regionId: c.south })).toMatchObject({ status: "refused" });
    expect(await previewSend(c.catalogId, c.bo, c.P, { kind: "all" })).toMatchObject({ status: "refused" });
    expect(await previewSend(c.catalogId, c.ana, "nope", { kind: "all" })).toEqual({ status: "not-found" });
  });
});
