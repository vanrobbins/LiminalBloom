// deleteStoreAdminAction: the admin guard first, a reason, the typed name, no password; the store pinned to the company the page showed.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), confirmedDelete: vi.fn(), revalidatePath: vi.fn() }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/admin/guard", () => ({ requirePlatformAdminForAction: mocks.guard }));
vi.mock("@/lib/admin/actions-core", () => ({ makeStoreManager: vi.fn() }));
vi.mock("@/lib/admin/actions-pause", () => ({ pauseStore: vi.fn(), restoreStore: vi.fn() }));
vi.mock("@/lib/stores/delete-flow", () => ({ confirmedDelete: mocks.confirmedDelete }));

import { deleteStoreAdminAction } from "./actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.guard.mockResolvedValue({ status: "ok", admin: { userId: "a1", name: "Ada Admin" } });
  mocks.confirmedDelete.mockResolvedValue({ status: "deleted", name: "Downtown" });
});

describe("deleteStoreAdminAction", () => {
  it("is refused without a fresh admin check, before anything is read", async () => {
    mocks.guard.mockResolvedValue({ status: "forbidden" });
    expect(await deleteStoreAdminAction("s1", "c1", "Downtown", "Closed down")).toMatchObject({ status: "refused" });
    expect(mocks.confirmedDelete).not.toHaveBeenCalled();
  });

  it("needs a reason of 5 to 500 characters", async () => {
    expect(await deleteStoreAdminAction("s1", "c1", "Downtown", "no")).toMatchObject({ status: "refused", message: "Give a reason of 5 to 500 characters." });
    expect(mocks.confirmedDelete).not.toHaveBeenCalled();
  });

  it("deletes with the reason and no password, pinned to the company the page showed", async () => {
    expect(await deleteStoreAdminAction("s1", "c1", "Downtown", " Closed down ")).toEqual({ status: "deleted", name: "Downtown" });
    expect(mocks.confirmedDelete).toHaveBeenCalledWith(expect.objectContaining({ storeId: "s1", via: "admin", expectCompanyId: "c1", typedName: "Downtown", reason: "Closed down", actor: { userId: "a1", name: "Ada Admin" } }));
    expect(mocks.confirmedDelete.mock.calls[0][0]).not.toHaveProperty("password");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/stores");
  });

  it("pins a standalone store as null, and refuses a company id that is not an id", async () => {
    await deleteStoreAdminAction("s1", null, "Downtown", "Closed down");
    expect(mocks.confirmedDelete).toHaveBeenCalledWith(expect.objectContaining({ expectCompanyId: null }));
    mocks.confirmedDelete.mockClear();
    expect(await deleteStoreAdminAction("s1", 42, "Downtown", "Closed down")).toMatchObject({ status: "refused" });
    expect(mocks.confirmedDelete).not.toHaveBeenCalled();
  });
});
