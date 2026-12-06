// What Home loads for each kind of viewer, from the dev database: only the cards their switches
// allow, nothing read for the rest, and no email in a viewer's data unless they manage people.

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { accessEvents, planogramAdjustments, planogramVersions, planograms, storeProducts } from "@/db/schema";
import { BUILTIN_ROLES, type BuiltinRoleKey } from "@/lib/access/roles";
import { dropPeople, makeInvitation, makePerson, makeStoreWithRoles, type StoreRoles } from "@/lib/access/test-roles";
import type { Switch } from "@/lib/access/switches";
import type { Member } from "@/lib/current-member";
import { addFixture, addProduct } from "@/lib/planograms/test-planograms";
import { dropStores, seedStoreFixtures } from "@/lib/products/test-stores";
import { storeToday } from "@/lib/time/format";
import { DEFAULT_TIMEZONE } from "@/lib/time/zones";

import { planogramSummaries } from "@/lib/planograms/queries";

import { vmTimeHub } from "@/lib/schedule/coverage";
import { homeTasks } from "@/lib/tasks/hub";
import { addTask } from "@/lib/tasks/test-tasks";

import { loadHome } from "./load";

vi.mock("@/lib/tasks/hub", async (original) => {
  const real = await original<typeof import("@/lib/tasks/hub")>();
  return { ...real, homeTasks: vi.fn(real.homeTasks) };
});

vi.mock("@/lib/schedule/coverage", async (original) => {
  const real = await original<typeof import("@/lib/schedule/coverage")>();
  return { ...real, vmTimeHub: vi.fn(real.vmTimeHub) };
});

vi.mock("@/lib/planograms/queries", async (original) => {
  const real = await original<typeof import("@/lib/planograms/queries")>();
  return { ...real, planogramSummaries: vi.fn(real.planogramSummaries) };
});

beforeEach(() => {
  vi.mocked(planogramSummaries).mockClear();
  vi.mocked(homeTasks).mockClear();
  vi.mocked(vmTimeHub).mockClear();
});

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const openSteps = (data: Awaited<ReturnType<typeof loadHome>>) => data.setup?.steps.filter((s) => s.state === "open" || s.state === "waiting").map((s) => s.key);
const NOW = new Date("2026-11-16T15:00:00Z");

function viewer(store: string, roles: StoreRoles, key: BuiltinRoleKey, switches?: Switch[], userId = "u"): Member {
  const def = BUILTIN_ROLES.find((r) => r.key === key)!;
  return { kind: "member", user: { id: userId, name: "Vi Ewer", email: "viewer@example.com" }, stores: [], activeStoreId: store, role: { id: roles[key], name: def.name, rank: def.rank }, switches: switches ?? [...def.switches], company: null, isPlatformAdmin: false, helpReplies: 0 };
}

/** A store with its manager, one fixture with a published planogram, an invitation and an access event naming an email. */
async function busyStore(label: string) {
  const { store, roles } = await makeStoreWithRoles(label);
  const manager = await makePerson(store, roles.store_manager);
  const { fixtureId } = await addFixture(store, { name: "Front table" });
  const planogramId = randomUUID();
  await db.insert(planograms).values({ id: planogramId, storeId: store, fixtureId, publishedVersion: 1, dueDate: "2026-11-13" });
  await db.insert(planogramVersions).values({ storeId: store, planogramId, number: 1, publishedAt: new Date("2026-11-10T10:00:00Z"), publishedByName: "Pat Publisher", placements: [] });
  await makeInvitation(store, manager.userId, roles.sales_associate);
  await db.insert(accessEvents).values({ storeId: store, actorName: "Van", event: "invitation_created", detail: { email: "secret.person@example.com", role: "Sales Associate" } });
  return { store, roles, manager, fixtureId };
}

describe("loadHome", () => {
  it("sends a viewer without people.manage no invitations, no changes and no email anywhere", async () => {
    const { store, roles } = await busyStore("home-priv");
    const data = await loadHome(viewer(store, roles, "vm_worker"), NOW);
    expect(data.invitations).toBeUndefined();
    expect(data.changes).toBeUndefined();
    expect(data.setup?.steps.map((r) => r.key)).toEqual(["planogram"]);
    expect(data.published?.map((p) => p.publisherName)).toEqual(["Pat Publisher"]);
    expect(JSON.stringify(data)).not.toContain("@");
  });

  it("gives a Sales Associate the recent publishes and nothing else", async () => {
    const { store, roles } = await busyStore("home-sa");
    const data = await loadHome(viewer(store, roles, "sales_associate"), NOW);
    expect(Object.keys(data)).toEqual(["published"]);
    expect(JSON.stringify(data)).not.toContain("@");
  });

  it("gives a Store Manager every card's data, the pending invitation with its email, and overdue judged on the store's today", async () => {
    const { store, roles, fixtureId } = await busyStore("home-mgr");
    await addProduct(store, (await seedStoreFixtures(store)).categoryId, "Loose Tee");
    const data = await loadHome(viewer(store, roles, "store_manager"), NOW);
    expect(storeToday(DEFAULT_TIMEZONE, NOW)).toBe("2026-11-16");
    expect(data.planograms?.rows.map((r) => [r.fixtureId, r.overdue])).toEqual([[fixtureId, true]]);
    expect(data.invitations).toHaveLength(1);
    expect(data.invitations?.[0]).toMatchObject({ roleName: "Sales Associate", state: "pending" });
    expect(data.invitations?.[0].email).toContain("@");
    expect(data.changes?.[0].text).toContain("secret.person@example.com");
    expect(data.notPlaced).toEqual({ products: 1, fixtures: 1 });
    expect(data.published).toHaveLength(1);
    expect(openSteps(data)).toEqual(["map"]);
  });

  it("reads no planogram data for a viewer with layout.edit alone, who still gets the layout step", async () => {
    const { store, roles } = await busyStore("home-layout");
    const data = await loadHome(viewer(store, roles, "sales_associate", ["view", "layout.edit"]), NOW);
    expect(openSteps(data)).toEqual(["map"]);
    expect(data.planograms).toBeUndefined();
    expect(data.notPlaced).toBeUndefined();
    expect(planogramSummaries).not.toHaveBeenCalled();
  });

  it("sends a people.manage viewer id null for an invitation to a role at or above their own, as People does", async () => {
    const { store, roles } = await makeStoreWithRoles("home-rank");
    const manager = await makePerson(store, roles.store_manager);
    await makeInvitation(store, manager.userId, roles.assistant_manager);
    await makeInvitation(store, manager.userId, roles.vm_manager);
    await makeInvitation(store, manager.userId, roles.sales_associate);
    const data = await loadHome(viewer(store, roles, "vm_manager"), NOW);
    const idByRole = Object.fromEntries((data.invitations ?? []).map((i) => [i.roleName, i.id]));
    expect(idByRole["Assistant Manager"]).toBeNull();
    expect(idByRole["Visual Merchandising Manager"]).toBeNull();
    expect(idByRole["Sales Associate"]).toEqual(expect.any(String));
  });

  it("gives a roles.manage viewer without people.manage the changes with no email, and no invitations", async () => {
    const { store, roles } = await busyStore("home-roles");
    const data = await loadHome(viewer(store, roles, "vm_worker", ["view", "roles.manage"]), NOW);
    expect(data.invitations).toBeUndefined();
    expect(data.changes?.length).toBeGreaterThan(0);
    expect(JSON.stringify(data)).not.toContain("@");
  });

  it("offers Invite your team to a lone manager, and counts only a still-pending invitation as an invitation", async () => {
    const { store, roles } = await makeStoreWithRoles("home-team");
    const manager = await makePerson(store, roles.store_manager);
    const lone = viewer(store, roles, "store_manager", undefined, manager.userId);
    expect(openSteps(await loadHome(lone, NOW))).toContain("team");
    await makeInvitation(store, manager.userId, roles.sales_associate);
    const open = await loadHome(lone, NOW);
    expect(openSteps(open)).not.toContain("team");
    const later = await loadHome(lone, new Date(NOW.getTime() + 30 * 86_400_000));
    expect(later.invitations?.[0].state).toBe("expired");
    expect(openSteps(later)).toContain("team");
  });

  it("sends Sold out (with its count) to a drafter only, and a Quick Adjust draft in the planogram rows", async () => {
    const { store, roles, fixtureId } = await busyStore("home-sold");
    const fx = await seedStoreFixtures(store);
    await db.update(storeProducts).set({ status: "sold_out" }).where(eq(storeProducts.productId, fx.productId));
    const [plan] = await db.select({ id: planograms.id }).from(planograms).where(eq(planograms.fixtureId, fixtureId));
    await db.insert(planogramAdjustments).values({ storeId: store, planogramId: plan.id, state: "draft", basedOnVersion: 1, createdByName: "Pat" });
    const worker = await loadHome(viewer(store, roles, "vm_worker"), NOW);
    expect(worker.soldOut).toMatchObject({ onDisplay: 1 });
    expect(worker.planograms?.rows.map((r) => [r.fixtureId, r.adjustment])).toEqual([[fixtureId, "draft"]]);
    expect((await loadHome(viewer(store, roles, "sales_associate"), NOW)).soldOut?.onDisplay).toBeUndefined();
    expect((await loadHome(viewer(store, roles, "sales_associate", ["view", "planograms.publish"]), NOW)).soldOut).toBeUndefined();
  });
});

describe("loadHome, tasks (0.8.1)", () => {
  it("gives each role its own tasks, and only a manager the team's; the team read never runs for anyone else", async () => {
    const { store, roles, manager } = await busyStore("home-tasks");
    const worker = await makePerson(store, roles.vm_worker);
    const mine = { store };
    await addTask(mine as never, { title: "Worker job", assignedTo: worker.userId, assignedToName: "Test person" });
    await addTask(mine as never, { title: "Manager job", assignedTo: manager.userId, assignedToName: "Test person" });
    await addTask(mine as never, { title: "Nobody's job" });

    const asWorker = { ...viewer(store, roles, "vm_worker"), user: { id: worker.userId, name: "Wes", email: "w@example.com" } };
    const w = await loadHome(asWorker, NOW);
    expect(w.yourTasks?.rows.map((t) => t.title)).toEqual(["Worker job"]);
    expect(w.teamTasks).toBeUndefined();
    expect(vi.mocked(homeTasks).mock.calls[0][3]).toEqual({ yours: true, team: false });

    vi.mocked(homeTasks).mockClear();
    const asManager = { ...viewer(store, roles, "store_manager"), user: { id: manager.userId, name: "Mia", email: "m@example.com" } };
    const m = await loadHome(asManager, NOW);
    expect(m.yourTasks?.rows.map((t) => t.title)).toEqual(["Manager job"]);
    expect(m.teamTasks?.rows.map((t) => t.title).sort()).toEqual(["Nobody's job", "Worker job"]);
    expect(vi.mocked(homeTasks).mock.calls[0][3]).toEqual({ yours: true, team: true });
  });

  it("leaves a Sales Associate with no tasks with no task card at all", async () => {
    const { store, roles } = await busyStore("home-tasks-sa");
    const data = await loadHome(viewer(store, roles, "sales_associate"), NOW);
    expect(data.yourTasks).toBeUndefined();
    expect(data.teamTasks).toBeUndefined();
  });
});

describe("loadHome, VM time (0.8.2)", () => {
  it("runs the VM time read only for schedule.edit, and never for a viewer without it", async () => {
    const { store, roles } = await busyStore("home-vm-no");
    const data = await loadHome(viewer(store, roles, "vm_worker"), NOW);
    expect(data.vmTime).toBeUndefined();
    expect(vmTimeHub).not.toHaveBeenCalled();
  });

  it("gives a Store Manager the unscheduled planogram and the store's today, and says the week has no day", async () => {
    const { store, roles, fixtureId } = await busyStore("home-vm-mgr");
    const data = await loadHome(viewer(store, roles, "store_manager"), NOW);
    expect(vi.mocked(vmTimeHub).mock.calls[0][1]).toBe("2026-11-16");
    expect(data.vmTime).toMatchObject({ total: 1, weekHasDays: false, today: "2026-11-16", tasks: [] });
    expect(data.vmTime?.planograms.map((p) => p.fixtureId)).toEqual([fixtureId]);
  });
});

describe("loadHome, stock products and the log (0.8.5)", () => {
  it("gives each viewer only the parts of Sold out and the cards their switches allow", async () => {
    const { store, roles } = await busyStore("home-parts");
    const fx = await seedStoreFixtures(store);
    await db.update(storeProducts).set({ status: "sold_out" }).where(eq(storeProducts.productId, fx.productId));
    const sa = await loadHome(viewer(store, roles, "sales_associate"), NOW);
    expect(sa.soldOut?.list?.count).toBe(1);
    expect(sa.soldOut?.onDisplay).toBeUndefined();
    expect([sa.onSale, sa.stockLog]).toEqual([undefined, undefined]);
    const draftOnly = await loadHome(viewer(store, roles, "sales_associate", ["view", "planograms.draft"]), NOW);
    expect(draftOnly.soldOut).toEqual({ onDisplay: 1 });
    const worker = await loadHome(viewer(store, roles, "vm_worker"), NOW);
    expect(worker.soldOut).toMatchObject({ list: { count: 1 }, onDisplay: 1 });
  });

  it("sends On sale only with products.sale, and the stock log reminder only with stock.report while last week's log is missing", async () => {
    const { store, roles } = await busyStore("home-sale-log");
    const fx = await seedStoreFixtures(store);
    await db.update(storeProducts).set({ status: "on_sale" }).where(eq(storeProducts.productId, fx.productId));
    expect((await loadHome(viewer(store, roles, "vm_worker"), NOW)).onSale?.count).toBe(1);
    expect((await loadHome(viewer(store, roles, "sales_associate"), NOW)).onSale).toBeUndefined();
    // The store is made now, long after that week: nothing is late yet.
    expect((await loadHome(viewer(store, roles, "assistant_manager"), NOW)).stockLog).toBeUndefined();
    await db.update(organization).set({ createdAt: new Date("2026-10-01T00:00:00Z") }).where(eq(organization.id, store));
    expect((await loadHome(viewer(store, roles, "assistant_manager"), NOW)).stockLog?.week).toBe("2026-11-09");
    expect((await loadHome(viewer(store, roles, "vm_manager"), NOW)).stockLog).toBeUndefined();
  });
});
