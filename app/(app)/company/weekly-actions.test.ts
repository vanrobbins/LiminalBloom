// Who may read /company's Weekly logs (0.7.9 F-S1): company.stock holders only; a regional manager reads their region's
// stores; the week is checked; the store and report ids go to the read as given alongside the guard's company and region.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireCompanyForAction: vi.fn(), weeklyLogs: vi.fn(async () => []), companyLogLines: vi.fn(async () => ({ lines: [], hasMore: false })) }));
vi.mock("@/lib/companies/guard", () => ({ requireCompanyPerson: vi.fn(), requireCompanyForAction: mocks.requireCompanyForAction }));
vi.mock("@/lib/stock/weekly-logs", () => ({ weeklyLogs: mocks.weeklyLogs, companyLogLines: mocks.companyLogLines }));

import { companyLogLinesAction, weeklyLogsAction } from "./weekly-actions";

const REPORT = "00000000-0000-4000-8000-000000000001";
const as = (role: string, regionId: string | null = null) =>
  mocks.requireCompanyForAction.mockResolvedValue({ status: "ok", person: { user: { id: "u1", name: "Ana" }, company: { id: "c1", role, regionId, switches: ["company.stock"] } } });

beforeEach(() => {
  vi.clearAllMocks();
  as("corporate_admin");
});

describe("weekly logs actions", () => {
  it("asks for company.stock and reads nothing without it", async () => {
    mocks.requireCompanyForAction.mockResolvedValue({ status: "forbidden" });
    expect(await weeklyLogsAction("2026-11-23")).toBeNull();
    expect(await companyLogLinesAction("s1", REPORT)).toBeNull();
    expect(mocks.requireCompanyForAction).toHaveBeenCalledWith("company.stock");
    expect(mocks.weeklyLogs).not.toHaveBeenCalled();
    expect(mocks.companyLogLines).not.toHaveBeenCalled();
  });

  it("reads the company's week, company-wide for an admin and the region for a regional manager", async () => {
    await weeklyLogsAction("2026-11-23");
    expect(mocks.weeklyLogs).toHaveBeenLastCalledWith("c1", null, "2026-11-23");
    as("regional_manager", "north");
    await weeklyLogsAction("2026-11-23");
    expect(mocks.weeklyLogs).toHaveBeenLastCalledWith("c1", "north", "2026-11-23");
    as("regional_manager", null);
    await weeklyLogsAction("2026-11-23");
    expect(mocks.weeklyLogs).toHaveBeenLastCalledWith("c1", "", "2026-11-23");
  });

  it("refuses a week that is not a Monday or lies in the future", async () => {
    expect(await weeklyLogsAction("2026-11-24")).toBeNull();
    expect(await weeklyLogsAction("2999-01-04")).toBeNull();
    expect(await weeklyLogsAction(5)).toBeNull();
    expect(mocks.weeklyLogs).not.toHaveBeenCalled();
  });

  it("reads lines with the guard's company and region next to the ids, and refuses a bad report id", async () => {
    as("regional_manager", "north");
    await companyLogLinesAction("s1", REPORT, "navy", 50);
    expect(mocks.companyLogLines).toHaveBeenCalledWith("c1", "north", "s1", REPORT, { query: "navy", offset: 50 });
    expect(await companyLogLinesAction("s1", "nope")).toBeNull();
    expect(await companyLogLinesAction(7, REPORT)).toBeNull();
    expect(mocks.companyLogLines).toHaveBeenCalledTimes(1);
  });
});
