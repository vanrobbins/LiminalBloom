// /company/roles: guarded like /company (company people only); editing needs company.roles, else read-only.

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCompanyPerson: vi.fn(),
  companyRolesView: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));
vi.mock("@/lib/companies/guard", () => ({ requireCompanyPerson: mocks.requireCompanyPerson }));
vi.mock("@/lib/companies/wide-roles-view", () => ({ companyRolesView: mocks.companyRolesView }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/(app)/company/roles/actions", () => ({}));
vi.mock("@/app/(app)/store/roles/actions", () => ({}));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

import { wideView } from "@/lib/companies/wide-roles-rows";
import { SWITCHES } from "@/lib/access/switches";

import RolesPage from "./page";

const USER = { id: "u1", name: "Ana", email: "ana@example.com" };
const ALL = ["company.settings", "company.structure", "company.people", "company.roles"];
const person = (role: string, switches: string[], kind = "member") => ({ kind, user: USER, company: { id: "c1", name: "Acme", role, regionId: null, regionName: null, switches }, activeStoreId: "s1" });
const defs = [{ id: "w1", name: "Educator", rank: 450, version: 1, switches: ["view" as const], requiresTwoFactor: false }];
const viewFor = (canEdit: boolean) => ({ ...wideView(defs, canEdit, canEdit ? [...SWITCHES] : [], ["Pioneer Place"]), viewerIsCompany: true, activity: [] });

beforeEach(() => vi.clearAllMocks());

describe("/company/roles", () => {
  it("lets the guard's redirect through (a store-only person goes to /no-access) and reads nothing", async () => {
    mocks.requireCompanyPerson.mockRejectedValue(new Error("redirect:/no-access"));
    await expect(RolesPage()).rejects.toThrow("redirect:/no-access");
    expect(mocks.companyRolesView).not.toHaveBeenCalled();
  });

  it("for an owner: the screen with Add role", async () => {
    mocks.requireCompanyPerson.mockResolvedValue(person("owner", ALL));
    mocks.companyRolesView.mockResolvedValue(viewFor(true));
    render(await RolesPage());
    expect(screen.getByRole("button", { name: "Add role" })).toBeInTheDocument();
    expect(mocks.companyRolesView).toHaveBeenCalled();
  });

  it("for a regional manager: the same ladder, read-only", async () => {
    mocks.requireCompanyPerson.mockResolvedValue(person("regional_manager", []));
    mocks.companyRolesView.mockResolvedValue(viewFor(false));
    render(await RolesPage());
    expect(screen.queryByRole("button", { name: "Add role" })).toBeNull();
    expect(screen.getAllByText("Educator").length).toBeGreaterThan(0);
  });

  it("sends a company person with no store to /company (the screen needs the shell)", async () => {
    mocks.requireCompanyPerson.mockResolvedValue(person("owner", ALL, "company-only"));
    await expect(RolesPage()).rejects.toThrow("redirect:/company");
  });
});
