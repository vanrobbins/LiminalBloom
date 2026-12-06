// deleteCompanyStoreAction: company.structure from the session, the store pinned to the person's own company, name and password passed on.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn(), confirmedDelete: vi.fn(), revalidatePath: vi.fn() }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth", () => ({ auth: { api: {} } }));
vi.mock("@/lib/access/set-active-store", () => ({ setActiveStore: vi.fn() }));
vi.mock("@/lib/companies/store-add", () => ({ addCompanyStore: vi.fn() }));
vi.mock("@/lib/companies/guard", () => ({ requireCompanyForAction: mocks.requireCompany }));
vi.mock("@/lib/stores/delete-flow", () => ({ confirmedDelete: mocks.confirmedDelete }));

import { deleteCompanyStoreAction } from "./store-actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireCompany.mockResolvedValue({ status: "ok", person: { user: { id: "u", name: "Ana Owner" }, company: { id: "c1" } } });
  mocks.confirmedDelete.mockResolvedValue({ status: "deleted", name: "Downtown" });
});

describe("deleteCompanyStoreAction", () => {
  it("needs company.structure, and a person without it (a regional manager) is refused before anything is read", async () => {
    mocks.requireCompany.mockResolvedValue({ status: "forbidden" });
    expect(await deleteCompanyStoreAction("s1", "Downtown", "pw")).toEqual({ status: "refused", message: "Your role can't change the company's structure." });
    expect(mocks.requireCompany).toHaveBeenCalledWith("company.structure");
    expect(mocks.confirmedDelete).not.toHaveBeenCalled();
  });

  it("deletes through the company path, pinned to the person's own company, and reloads the layout", async () => {
    expect(await deleteCompanyStoreAction("s1", "Downtown", "pw")).toEqual({ status: "deleted", name: "Downtown" });
    expect(mocks.confirmedDelete).toHaveBeenCalledWith(expect.objectContaining({ storeId: "s1", via: "company", expectCompanyId: "c1", typedName: "Downtown", password: "pw", actor: { userId: "u", name: "Ana Owner" } }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("passes a refusal on and reloads nothing", async () => {
    mocks.confirmedDelete.mockResolvedValue({ status: "refused", message: "That password isn't right.", field: "password" });
    expect(await deleteCompanyStoreAction("s1", "Downtown", "bad")).toMatchObject({ status: "refused" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses input that is not three texts", async () => {
    expect(await deleteCompanyStoreAction("", "x", "y")).toMatchObject({ status: "refused" });
    expect(await deleteCompanyStoreAction("s1", 5, "y")).toMatchObject({ status: "refused" });
    expect(mocks.confirmedDelete).not.toHaveBeenCalled();
  });
});
