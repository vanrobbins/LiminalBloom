// The company-wide role actions: each one re-reads the person from the session (the guard), refuses without
// company.roles, and hands the library the person's own company id, user and role, never the browser's.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCompanyForAction: vi.fn(),
  addWideRole: vi.fn(),
  renameWideRole: vi.fn(),
  setWideTwoFactor: vi.fn(),
  saveWideSwitches: vi.fn(),
  moveWideRole: vi.fn(),
  readWideDeleteCounts: vi.fn(),
  deleteWideRole: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/companies/guard", () => ({ requireCompanyForAction: mocks.requireCompanyForAction }));
vi.mock("@/lib/companies/wide-roles-add", () => ({ addWideRole: mocks.addWideRole }));
vi.mock("@/lib/companies/wide-roles-edit", () => ({ renameWideRole: mocks.renameWideRole, setWideTwoFactor: mocks.setWideTwoFactor }));
vi.mock("@/lib/companies/wide-roles-permissions", () => ({ saveWideSwitches: mocks.saveWideSwitches }));
vi.mock("@/lib/companies/wide-roles-move", () => ({ moveWideRole: mocks.moveWideRole }));
vi.mock("@/lib/companies/wide-roles-delete", () => ({ readWideDeleteCounts: mocks.readWideDeleteCounts, deleteWideRole: mocks.deleteWideRole }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { addWideRoleAction, deleteWideRoleAction, moveWideRoleAction, renameWideRoleAction, saveWideSwitchesAction, setWideTwoFactorAction, wideDeleteCountsAction } from "./actions";

const person = (role: string) => ({ status: "ok", person: { user: { id: "u1", name: "Ana" }, company: { id: "c1", role } } });
const ACTOR = { userId: "u1", name: "Ana", role: "owner" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireCompanyForAction.mockResolvedValue(person("owner"));
});

describe("company-wide role actions", () => {
  it("refuse a person without company.roles before touching the library (a regional manager)", async () => {
    mocks.requireCompanyForAction.mockResolvedValue({ status: "forbidden" });
    const calls = [
      await addWideRoleAction("Educator", "builtin:vm_worker", ["view"]),
      await renameWideRoleAction("w1", 1, "Coach"),
      await setWideTwoFactorAction("w1", 1, true),
      await saveWideSwitchesAction([{ roleId: "w1", version: 1, switches: ["view"] }]),
      await moveWideRoleAction("w1", "up", "builtin:vm_worker"),
      await wideDeleteCountsAction("w1"),
      await deleteWideRoleAction("w1", null, 0),
    ];
    expect(calls.every((c) => (c as { status: string }).status === "forbidden")).toBe(true);
    expect(mocks.requireCompanyForAction).toHaveBeenCalledWith("company.roles");
    for (const fn of [mocks.addWideRole, mocks.renameWideRole, mocks.setWideTwoFactor, mocks.saveWideSwitches, mocks.moveWideRole, mocks.readWideDeleteCounts, mocks.deleteWideRole]) expect(fn).not.toHaveBeenCalled();
  });

  it("add: takes the company and the actor from the session and parses the place into a ladder ref, then revalidates", async () => {
    mocks.addWideRole.mockResolvedValue({ status: "added", id: "w9", name: "Educator", stores: 2 });
    const result = await addWideRoleAction("Educator", "builtin:vm_worker", ["view", "products.sale"]);
    expect(result).toMatchObject({ status: "added", name: "Educator" });
    expect(mocks.addWideRole).toHaveBeenCalledWith("c1", ACTOR, { name: "Educator", below: { kind: "builtin", key: "vm_worker" }, switches: ["view", "products.sale"] });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/company/roles");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/company");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/store/roles");
  });

  it("re-reads the person on every call: a person who lost the role between two calls is refused the second", async () => {
    mocks.renameWideRole.mockResolvedValue({ status: "renamed", from: "A", to: "B", stores: 1 });
    await renameWideRoleAction("w1", 3, "B");
    mocks.requireCompanyForAction.mockResolvedValue({ status: "forbidden" });
    expect(await renameWideRoleAction("w1", 3, "C")).toEqual({ status: "forbidden" });
    expect(mocks.requireCompanyForAction).toHaveBeenCalledTimes(2);
    expect(mocks.renameWideRole).toHaveBeenCalledTimes(1);
    expect(mocks.renameWideRole).toHaveBeenCalledWith("c1", ACTOR, "w1", 3, "B");
  });

  it("move: passes the neighbour as a ladder ref; delete: seenCount and the target ref; an unusable id is invalid", async () => {
    mocks.moveWideRole.mockResolvedValue({ status: "moved", name: "Educator", past: "Sales Associate", direction: "down", stores: 2 });
    await moveWideRoleAction("w1", "down", "builtin:sales_associate");
    expect(mocks.moveWideRole).toHaveBeenCalledWith("c1", ACTOR, "w1", "down", { kind: "builtin", key: "sales_associate" });
    mocks.deleteWideRole.mockResolvedValue({ status: "deleted", name: "Educator", people: 2, invitations: 0, stores: 2, movedTo: "Greeter" });
    await deleteWideRoleAction("w1", "w2", 2);
    expect(mocks.deleteWideRole).toHaveBeenCalledWith("c1", ACTOR, "w1", { kind: "company", id: "w2" }, 2);
    expect(await moveWideRoleAction("w1", "sideways", "x")).toEqual({ status: "invalid" });
    expect(await moveWideRoleAction("w1", "up", "builtin:nope")).toEqual({ status: "invalid" });
    expect(await deleteWideRoleAction("w1", "builtin:nope", 0)).toEqual({ status: "invalid" });
  });

  it("does not revalidate a refusal", async () => {
    mocks.setWideTwoFactor.mockResolvedValue({ status: "stale" });
    await setWideTwoFactorAction("w1", 1, true);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("reads delete counts for the person's own company", async () => {
    mocks.readWideDeleteCounts.mockResolvedValue({ stores: [], people: 0, invitations: 0, total: 0 });
    await wideDeleteCountsAction("w1");
    expect(mocks.readWideDeleteCounts).toHaveBeenCalledWith("c1", "w1");
  });
});
