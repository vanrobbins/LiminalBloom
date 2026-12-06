// deleteStoreAdminAction: the admin guard first, a reason, the typed name, no password; the store pinned to the company it has at the click.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), confirmedDelete: vi.fn(), read: vi.fn(), revalidatePath: vi.fn() }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/admin/guard", () => ({ requirePlatformAdminForAction: mocks.guard }));
vi.mock("@/lib/admin/actions-core", () => ({ makeStoreManager: vi.fn() }));
vi.mock("@/lib/admin/actions-pause", () => ({ pauseStore: vi.fn(), restoreStore: vi.fn() }));
vi.mock("@/lib/stores/delete", () => ({ readStoreToDelete: mocks.read }));
vi.mock("@/lib/stores/delete-flow", () => ({ confirmedDelete: mocks.confirmedDelete }));

import { deleteStoreAdminAction } from "./actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.guard.mockResolvedValue({ status: "ok", admin: { userId: "a1", name: "Ada Admin" } });
  mocks.read.mockResolvedValue({ name: "Downtown", companyId: "c1" });
  mocks.confirmedDelete.mockResolvedValue({ status: "deleted", name: "Downtown" });
});

describe("deleteStoreAdminAction", () => {
  it("is refused without a fresh admin check, before anything is read", async () => {
    mocks.guard.mockResolvedValue({ status: "forbidden" });
    expect(await deleteStoreAdminAction("s1", "Downtown", "Closed down")).toMatchObject({ status: "refused" });
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.confirmedDelete).not.toHaveBeenCalled();
  });

  it("needs a reason of 5 to 500 characters", async () => {
    expect(await deleteStoreAdminAction("s1", "Downtown", "no")).toMatchObject({ status: "refused", message: "Give a reason of 5 to 500 characters." });
    expect(mocks.confirmedDelete).not.toHaveBeenCalled();
  });

  it("deletes with the reason and no password, pinned to the store's company as it is now", async () => {
    expect(await deleteStoreAdminAction("s1", "Downtown", " Closed down ")).toEqual({ status: "deleted", name: "Downtown" });
    expect(mocks.confirmedDelete).toHaveBeenCalledWith(expect.objectContaining({ storeId: "s1", via: "admin", expectCompanyId: "c1", typedName: "Downtown", reason: "Closed down", actor: { userId: "a1", name: "Ada Admin" } }));
    expect(mocks.confirmedDelete.mock.calls[0][0]).not.toHaveProperty("password");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/stores");
  });

  it("says a store that is already gone is gone", async () => {
    mocks.read.mockResolvedValue(null);
    expect(await deleteStoreAdminAction("s1", "Downtown", "Closed down")).toMatchObject({ status: "refused", message: "This store is already gone." });
  });
});
