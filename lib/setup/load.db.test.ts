// `loadSetup` against the dev database (0.8.9 spec §4): done is read from the store's data, skips come from the table, and only
// the reads a viewer's steps need run.

import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { planogramVersions, planograms } from "@/db/schema";
import { BUILTIN_ROLES, type BuiltinRoleKey } from "@/lib/access/roles";
import { dropPeople, makeInvitation, makePerson, makeStoreWithRoles, type StoreRoles } from "@/lib/access/test-roles";
import type { Member } from "@/lib/current-member";
import { homeReads } from "@/lib/home/queries";
import { planogramSummaries } from "@/lib/planograms/queries";
import { addFixture } from "@/lib/planograms/test-planograms";
import { dropStores, seedStoreFixtures } from "@/lib/products/test-stores";

import { loadSetup } from "./load";
import { insertSkips } from "./skips";

vi.mock("@/lib/planograms/queries", async (original) => {
  const real = await original<typeof import("@/lib/planograms/queries")>();
  return { ...real, planogramSummaries: vi.fn(real.planogramSummaries) };
});
vi.mock("@/lib/home/queries", async (original) => {
  const real = await original<typeof import("@/lib/home/queries")>();
  return { ...real, homeReads: vi.fn(real.homeReads) };
});

beforeEach(() => {
  vi.mocked(planogramSummaries).mockClear();
  vi.mocked(homeReads).mockClear();
});
afterAll(async () => {
  await dropStores();
  await dropPeople();
});

function viewer(store: string, roles: StoreRoles, key: BuiltinRoleKey, userId = "u"): Member {
  const def = BUILTIN_ROLES.find((r) => r.key === key)!;
  return { kind: "member", user: { id: userId, name: "Vi Ewer", email: "viewer@example.com" }, stores: [], activeStoreId: store, role: { id: roles[key], name: def.name, rank: def.rank }, switches: [...def.switches], company: null, isPlatformAdmin: false, helpReplies: 0 };
}
const stateOf = (p: Awaited<ReturnType<typeof loadSetup>>) => Object.fromEntries(p.steps.map((s) => [s.key, s.state]));

describe("loadSetup", () => {
  it("shows a new store with its manager: map open, fixtures waiting, team done by nobody yet", async () => {
    const { store, roles } = await makeStoreWithRoles("setup-new");
    const manager = await makePerson(store, roles.store_manager);
    const p = await loadSetup(viewer(store, roles, "store_manager", manager.userId));
    expect(stateOf(p)).toEqual({ map: "open", fixtures: "waiting", products: "open", planogram: "waiting", team: "open" });
    expect(p).toMatchObject({ required: 5, done: 0, remaining: 5, next: "map" });
  });

  it("reads done from the store's data: a fixture, a product, a published planogram, an invitation", async () => {
    const { store, roles } = await makeStoreWithRoles("setup-data");
    const manager = await makePerson(store, roles.store_manager);
    const { fixtureId } = await addFixture(store, { name: "Front table" });
    await seedStoreFixtures(store);
    const planogramId = randomUUID();
    await db.insert(planograms).values({ id: planogramId, storeId: store, fixtureId, publishedVersion: 1 });
    await db.insert(planogramVersions).values({ storeId: store, planogramId, number: 1, publishedAt: new Date(), publishedByName: "Pat", placements: [] });
    await makeInvitation(store, manager.userId, roles.sales_associate);
    const p = await loadSetup(viewer(store, roles, "store_manager", manager.userId));
    expect(stateOf(p)).toMatchObject({ fixtures: "done", products: "done", planogram: "done", team: "done" });
    expect(p.steps.find((s) => s.key === "planogram")?.detail).toBe("Front table published");
  });

  it("shows a stored skip with its name, and not a skip of a step the viewer cannot see", async () => {
    const { store, roles } = await makeStoreWithRoles("setup-skip");
    const sam = await makePerson(store, roles.store_manager);
    await insertSkips({ storeId: store, userId: sam.userId, name: "Sam Lee" }, ["products", "team"]);
    const p = await loadSetup(viewer(store, roles, "vm_manager", sam.userId));
    expect(p.steps.find((s) => s.key === "products")).toMatchObject({ state: "skipped", skippedByName: "Sam Lee" });
    expect(p.skipped).toBe(2);
    const worker = await loadSetup(viewer(store, roles, "vm_worker"));
    expect(worker.steps.map((s) => s.key)).toEqual(["planogram"]);
    expect(worker.skipped).toBe(0);
  });

  it("runs no read for a Sales Associate, and no summaries for a layout-only viewer", async () => {
    const { store, roles } = await makeStoreWithRoles("setup-reads");
    const p = await loadSetup(viewer(store, roles, "sales_associate"));
    expect(p.steps).toEqual([]);
    expect(planogramSummaries).not.toHaveBeenCalled();
    expect(homeReads).not.toHaveBeenCalled();
  });
});
