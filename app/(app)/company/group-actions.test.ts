// 0.7.4 S3: the volume group and climate actions with the real guards against the dev database; only the session is
// stood in for. company.structure is held by an owner and a corporate admin, not by a regional manager or a store member.

import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { db } from "@/db";
import { regions, storeProfiles, volumeGroups } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { assignCompanyRole, dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { addVolumeGroupAction, deleteVolumeGroupAction, renameVolumeGroupAction, setRegionClimateAction, setStoreClimateAction, setStoreVolumeGroupAction, volumeGroupImpactAction } from "./actions";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

beforeEach(() => vi.clearAllMocks());

const signedInAs = (userId: string) => mocks.getSession.mockResolvedValue({ user: { id: userId, name: "Test person", email: `${userId}@example.com`, termsVersion: TERMS_VERSION }, session: { id: "s", activeStoreId: null, activeOrganizationId: null } });

async function acme(label: string) {
  const company = await makeCompany(label, await makeBareAccount(`${label}-owner`));
  const north = await makeRegion(company.id, "North");
  const store = await makeCompanyStore(company.id, north, label);
  const [group] = await db.insert(volumeGroups).values({ companyId: company.id, name: "High" }).returning({ id: volumeGroups.id });
  return { company, north, store, group: group!.id };
}

describe("group actions", { timeout: 30_000 }, () => {
  it("a corporate admin runs each of them", async () => {
    const t = await acme("ga-adm");
    const admin = await makeBareAccount("ga-adm-admin");
    await assignCompanyRole(t.company.id, admin, "corporate_admin");
    signedInAs(admin);
    expect(await addVolumeGroupAction("Low")).toMatchObject({ status: "saved" });
    expect(await addVolumeGroupAction("low")).toMatchObject({ status: "refused" });
    expect(await renameVolumeGroupAction(t.group, "Higher", "High", 1)).toMatchObject({ status: "saved" });
    expect(await setStoreVolumeGroupAction(t.store.store, t.group)).toMatchObject({ status: "saved" });
    expect(await setRegionClimateAction(t.north, "hot")).toMatchObject({ status: "saved" });
    expect(await setStoreClimateAction(t.store.store, "cold")).toMatchObject({ status: "saved" });
    expect(await setStoreClimateAction(t.store.store, "lava")).toMatchObject({ status: "refused" });
    expect(await volumeGroupImpactAction(t.group)).toEqual({ status: "ok", stores: 1, products: 0 });
    expect(await deleteVolumeGroupAction(t.group)).toMatchObject({ status: "saved" });
    expect((await db.select({ c: regions.climate }).from(regions).where(eq(regions.id, t.north)))[0].c).toBe("hot");
    expect((await db.select({ c: storeProfiles.climateOverride }).from(storeProfiles).where(eq(storeProfiles.storeId, t.store.store)))[0].c).toBe("cold");
  });

  it("a regional manager holds no company.structure: every one is refused and nothing changes", async () => {
    const t = await acme("ga-rm");
    const manager = await makeBareAccount("ga-rm-mgr");
    await assignCompanyRole(t.company.id, manager, "regional_manager", t.north);
    signedInAs(manager);
    const refused = { status: "refused" };
    expect(await addVolumeGroupAction("Low")).toMatchObject(refused);
    expect(await renameVolumeGroupAction(t.group, "Higher", "High", 1)).toMatchObject(refused);
    expect(await volumeGroupImpactAction(t.group)).toMatchObject(refused);
    expect(await deleteVolumeGroupAction(t.group)).toMatchObject(refused);
    expect(await setStoreVolumeGroupAction(t.store.store, t.group)).toMatchObject(refused);
    expect(await setRegionClimateAction(t.north, "hot")).toMatchObject(refused);
    expect(await setStoreClimateAction(t.store.store, "hot")).toMatchObject(refused);
    expect(await db.select().from(volumeGroups).where(eq(volumeGroups.companyId, t.company.id))).toHaveLength(1);
    expect((await db.select({ c: regions.climate }).from(regions).where(eq(regions.id, t.north)))[0].c).toBeNull();
  });
});
