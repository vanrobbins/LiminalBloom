// The real setup actions with the real current-member and resolveAccess against the dev database; only Better Auth's session is stood in for.

import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { db } from "@/db";
import { storeSetupSkips } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles, type StoreRoles } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";

import { skipRemainingSteps, skipSetupStep, unskipSetupStep } from "./actions";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

describe("setup skip actions", () => {
  let store: string;
  let roles: StoreRoles;

  beforeEach(async () => {
    mocks.revalidatePath.mockClear();
    ({ store, roles } = await makeStoreWithRoles("setup-actions"));
  });

  async function signInAs(role: keyof StoreRoles) {
    const { userId } = await makePerson(store, roles[role]);
    mocks.getSession.mockResolvedValue({ user: { id: userId, name: "Sam Lee", email: `${userId}@example.com`, termsVersion: TERMS_VERSION }, session: { activeStoreId: store, activeOrganizationId: null } });
  }
  const skipped = async () => (await db.select().from(storeSetupSkips).where(eq(storeSetupSkips.storeId, store))).map((r) => r.step).sort();

  it("skips and undoes a step with its switch, naming the person, and refreshes /setup and /home", async () => {
    await signInAs("store_manager");
    expect(await skipSetupStep("team")).toEqual({ status: "ok" });
    expect(await skipSetupStep("team")).toEqual({ status: "ok" });
    const rows = await db.select().from(storeSetupSkips).where(eq(storeSetupSkips.storeId, store));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ step: "team", skippedByName: "Sam Lee" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/setup");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/home");
    expect(await unskipSetupStep("team")).toEqual({ status: "ok" });
    expect(await skipped()).toEqual([]);
  });

  it("refuses a step the role has no switch for, and leaves the table alone", async () => {
    await signInAs("vm_worker");
    expect(await skipSetupStep("team")).toMatchObject({ status: "refused" });
    expect(await skipSetupStep("map")).toMatchObject({ status: "refused" });
    // A VM Worker can draft but not publish, so the planogram step is not theirs to skip: it would hide it from the publishers.
    expect(await skipSetupStep("planogram")).toMatchObject({ status: "refused" });
    expect(await skipped()).toEqual([]);
    await signInAs("store_manager");
    await skipSetupStep("team");
    await signInAs("vm_worker");
    expect(await unskipSetupStep("team")).toMatchObject({ status: "refused" });
    expect(await skipped()).toEqual(["team"]);
  });

  it("refuses a step that is not on the list", async () => {
    await signInAs("store_manager");
    for (const bad of ["walk", "", null, 4, { step: "map" }]) expect(await skipSetupStep(bad)).toMatchObject({ status: "refused" });
    expect(await skipped()).toEqual([]);
  });

  it("skips the rest from the server's own list: only the viewer's open required steps", async () => {
    await signInAs("vm_manager");
    expect(await skipRemainingSteps()).toEqual({ status: "ok", skipped: 5 });
    expect(await skipped()).toEqual(["fixtures", "map", "planogram", "products", "team"]);
    await signInAs("vm_worker");
    expect(await skipRemainingSteps()).toEqual({ status: "ok", skipped: 0 });
  });

  it("skips only a viewer's own steps, never one they cannot do", async () => {
    await signInAs("vm_worker");
    expect(await skipRemainingSteps()).toEqual({ status: "ok", skipped: 0 });
    expect(await skipped()).toEqual([]);
  });
});
