// Approving an upgrade (0.8.10 spec §5.2, §8) against the dev database: the store's catalog row moves in place (same ids), custom roles become
// company-wide roles on the default ladder, the requester's own member row goes and everyone else keeps theirs, and every refusal changes nothing.

import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { member } from "@/db/auth-schema";
import { accessEvents, catalogs, companies, companyEvents, companyRequests, companyWideRoles, platformEvents, roleDefinitions, storeCatalogs, storeProducts, storeProfiles, storeSuspensions } from "@/db/schema";
import { builtinRole } from "@/lib/access/roles";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropStores, seedStoreFixtures } from "@/lib/products/test-stores";

import { approveRequest } from "./approve";
import { dropCompanies, makeBareAccount, makeCompany, makeCompanyStore } from "./test-companies";
import { defaultStoreProblem } from "./wide-roles-default";

afterAll(async () => {
  await db.delete(companyRequests).where(sql`${companyRequests.companyName} like 'T-upg %'`);
  await dropStores();
  // The companies the approvals made (a company with a store profile cannot go, so after the stores; an owner's account cannot go before its company).
  await db.delete(companies).where(sql`${companies.name} like 'T-upg %'`);
  await dropCompanies();
  await dropPeople();
});

const REASON = "Verified the store";

async function setup(label: string, options: { custom?: boolean } = { custom: true }) {
  const s = await makeStoreWithRoles(label);
  const requester = await makePerson(s.store, s.roles.store_manager);
  const second = await makePerson(s.store, s.roles.assistant_manager);
  let lead: string | null = null;
  if (options.custom) {
    // Between the Assistant Manager and the VM Manager, with the VM Manager's switches (so it nests).
    const [row] = await db.insert(roleDefinitions).values({ storeId: s.store, name: "Floor Lead", rank: 250, switches: [...builtinRole("vm_manager").switches] }).returning({ id: roleDefinitions.id });
    lead = row.id;
    await db.update(member).set({ roleId: lead }).where(eq(member.id, second.memberId));
  }
  const fixtures = await seedStoreFixtures(s.store);
  const admin = { userId: await makeBareAccount(`${label}-admin`), name: "Ada Admin" };
  const [request] = await db.insert(companyRequests).values({ requesterId: requester.userId, companyName: `T-upg ${randomUUID().slice(0, 6)}`, kind: "upgrade", storeId: s.store, storeName: "Downtown" }).returning();
  return { ...s, requester, second, lead, fixtures, admin, request, input: { id: request.id, version: request.version } };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const catalogRows = async (store: string) => db.select().from(catalogs).where(eq(catalogs.storeId, store));
const untouched = async (t: Setup) => {
  expect((await catalogRows(t.store)).length).toBe(1);
  expect(await db.select().from(storeProfiles).where(eq(storeProfiles.storeId, t.store))).toEqual([]);
  expect((await db.select().from(member).where(eq(member.id, t.requester.memberId))).length).toBe(1);
  expect((await db.select().from(companyRequests).where(eq(companyRequests.id, t.request.id)))[0].status).toBe("pending");
  expect(await db.select().from(companies).where(eq(companies.ownerUserId, t.requester.userId))).toEqual([]);
};

describe("approveRequest for an upgrade", () => {
  it("makes the store the company's first store, moving the catalog row in place", async () => {
    const t = await setup("upg-main");
    const [before] = await catalogRows(t.store);
    const out = await approveRequest(t.admin, t.input, REASON);
    expect(out).toMatchObject({ status: "done", name: t.request.companyName });
    if (out.status !== "done") throw new Error(out.status);
    const company = out.companyId;

    // The catalog row is the same row (same id), now the company's; no second catalog; products and the store's carried rows are the same.
    const owned = await db.select().from(catalogs).where(eq(catalogs.companyId, company));
    expect(owned).toHaveLength(1);
    expect(owned[0]).toMatchObject({ id: before.id, storeId: null });
    expect((await db.select().from(storeCatalogs).where(eq(storeCatalogs.storeId, t.store)))[0].catalogId).toBe(before.id);
    expect((await db.select().from(storeProducts).where(eq(storeProducts.storeId, t.store))).map((r) => r.productId)).toEqual([t.fixtures.productId]);

    // The store is the company's, its owner is the requester, and the requester's own member row is gone while the second person keeps theirs.
    expect((await db.select().from(storeProfiles).where(eq(storeProfiles.storeId, t.store)))[0]).toMatchObject({ companyId: company, regionId: null, volumeGroupId: null });
    expect((await db.select().from(companies).where(eq(companies.id, company)))[0].ownerUserId).toBe(t.requester.userId);
    expect(await db.select().from(member).where(eq(member.id, t.requester.memberId))).toEqual([]);
    expect((await db.select().from(member).where(eq(member.id, t.second.memberId)))[0].roleId).toBe(t.lead);

    // The custom role is company-wide now, on the default ladder, and the store row points at it.
    const wide = await db.select().from(companyWideRoles).where(eq(companyWideRoles.companyId, company));
    expect(wide).toEqual([expect.objectContaining({ name: "Floor Lead", rank: 250, switches: [...builtinRole("vm_manager").switches] })]);
    expect((await db.select().from(roleDefinitions).where(eq(roleDefinitions.id, t.lead!)))[0]).toMatchObject({ companyRoleId: wide[0].id, rank: 250, storeId: t.store });
    expect(defaultStoreProblem(wide.map((w) => ({ id: w.id, name: w.name, rank: w.rank, switches: w.switches as never[] })))).toBeNull();

    // Logs and the decision.
    expect((await db.select().from(companyEvents).where(eq(companyEvents.companyId, company))).map((e) => e.event).sort()).toEqual(["company_created", "store_added"]);
    expect((await db.select().from(companyEvents).where(eq(companyEvents.event, "store_added")).limit(500)).find((e) => e.companyId === company)?.detail).toMatchObject({ store: expect.stringContaining("Test store"), upgraded: true });
    expect((await db.select().from(accessEvents).where(eq(accessEvents.storeId, t.store))).filter((e) => e.event === "store_joined_company")).toHaveLength(1);
    expect((await db.select().from(platformEvents).where(eq(platformEvents.targetId, t.request.id)))[0]).toMatchObject({ action: "company_approved", companyId: company, detail: expect.objectContaining({ upgradedStore: expect.stringContaining("Test store") }) });
    expect((await db.select().from(companyRequests).where(eq(companyRequests.id, t.request.id)))[0]).toMatchObject({ status: "approved", companyId: company });
  });

  it("upgrades a store with no custom roles too, and takes the requester out of another company", async () => {
    const t = await setup("upg-plain", { custom: false });
    const owner = await makeBareAccount("upg-old-owner");
    const old = await makeCompany("upg-old", owner);
    const oldStore = await makeCompanyStore(old.id, null, "upg-old-store");
    await db.insert(member).values({ id: randomUUID(), organizationId: oldStore.store, userId: t.requester.userId, role: "member", roleId: oldStore.roles.sales_associate, createdAt: new Date() });
    const out = await approveRequest(t.admin, t.input, REASON);
    expect(out.status).toBe("done");
    expect(await db.select().from(member).where(sql`${member.organizationId} = ${oldStore.store} and ${member.userId} = ${t.requester.userId}`)).toEqual([]);
    if (out.status === "done") expect(await db.select().from(companyWideRoles).where(eq(companyWideRoles.companyId, out.companyId))).toEqual([]);
  });

  it("changes nothing when the store was deleted from the request, became a company's, or lost its Store Manager", async () => {
    const gone = await setup("upg-gone");
    await db.update(companyRequests).set({ storeId: null }).where(eq(companyRequests.id, gone.request.id));
    expect(await approveRequest(gone.admin, gone.input, REASON)).toEqual({ status: "store-gone" });
    await untouched(gone);

    const joined = await setup("upg-joined");
    const owner = await makeBareAccount("upg-joined-owner");
    const other = await makeCompany("upg-joined-co", owner);
    await db.insert(storeProfiles).values({ storeId: joined.store, companyId: other.id });
    expect(await approveRequest(joined.admin, joined.input, REASON)).toEqual({ status: "store-changed" });
    expect((await db.select().from(catalogs).where(eq(catalogs.storeId, joined.store))).length).toBe(1);

    const demoted = await setup("upg-demoted");
    await db.update(member).set({ roleId: demoted.roles.assistant_manager }).where(eq(member.id, demoted.requester.memberId));
    expect(await approveRequest(demoted.admin, demoted.input, REASON)).toEqual({ status: "store-changed" });
    await untouched(demoted);
  });

  it("refuses a store paused since the request, changes nothing, and approves once it is restored", async () => {
    const t = await setup("upg-paused");
    await db.insert(storeSuspensions).values({ storeId: t.store, reason: "Testing", suspendedByName: "Liminal Bloom" });
    expect(await approveRequest(t.admin, t.input, REASON)).toEqual({ status: "store-paused" });
    await untouched(t);
    await db.delete(storeSuspensions).where(eq(storeSuspensions.storeId, t.store));
    expect(await approveRequest(t.admin, t.input, REASON)).toMatchObject({ status: "done" });
  });

  it("refuses when the requester became an owner, or another member is in another company now", async () => {
    const a = await setup("upg-owns");
    await makeCompany("upg-owns-co", a.requester.userId);
    expect(await approveRequest(a.admin, a.input, REASON)).toMatchObject({ status: "owner" });
    expect(await db.select().from(catalogs).where(eq(catalogs.storeId, a.store))).toHaveLength(1);

    const b = await setup("upg-else");
    const owner = await makeBareAccount("upg-else-owner");
    const co = await makeCompany("upg-else-co", owner);
    const theirs = await makeCompanyStore(co.id, null, "upg-else-store");
    await db.insert(member).values({ id: randomUUID(), organizationId: theirs.store, userId: b.second.userId, role: "member", roleId: theirs.roles.sales_associate, createdAt: new Date() });
    expect(await approveRequest(b.admin, b.input, REASON)).toEqual({ status: "member-elsewhere", names: ["Test person"] });
    await untouched(b);
  });

  it("refuses when a custom role has a built-in's name (any case), and changes nothing", async () => {
    const t = await setup("upg-name", { custom: false });
    // Built-ins can be renamed, so a store can hold a custom "Sales Associate"; as a company-wide role it would break every store added later.
    await db.update(roleDefinitions).set({ name: "Cashier" }).where(eq(roleDefinitions.id, t.roles.sales_associate));
    await db.insert(roleDefinitions).values({ storeId: t.store, name: "sales ASSOCIATE", rank: 250, switches: [...builtinRole("vm_manager").switches] });
    expect(await approveRequest(t.admin, t.input, REASON)).toEqual({ status: "role-name" });
    await untouched(t);
  });

  it("is refused for a request already decided or at an old version", async () => {
    const t = await setup("upg-twice");
    expect(await approveRequest(t.admin, { ...t.input, version: t.input.version + 5 }, REASON)).toEqual({ status: "already" });
    expect((await approveRequest(t.admin, t.input, REASON)).status).toBe("done");
    expect(await approveRequest(t.admin, t.input, REASON)).toEqual({ status: "already" });
  });

  it("is one statement: a failure part-way leaves nothing", async () => {
    const t = await setup("upg-fail", { custom: false });
    // A role name past the company-wide 40 characters passes the store's table and fails the company's check, after the company and the catalog move.
    await db.insert(roleDefinitions).values({ storeId: t.store, name: "N".repeat(45), rank: 250, switches: [...builtinRole("vm_manager").switches] });
    await expect(approveRequest(t.admin, t.input, REASON)).rejects.toThrow();
    await untouched(t);
    expect(await db.select().from(companies).where(sql`${companies.name} = ${t.request.companyName}`)).toEqual([]);
  });
});
