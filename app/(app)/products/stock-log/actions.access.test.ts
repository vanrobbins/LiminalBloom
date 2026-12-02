// Who may use the weekly stock log actions (0.7.4 spec §6): uploading holds stock.report; reading holds view.
// The writes and reads are stood in for, so "writes nothing" is a mock never called.

import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const stock = vi.hoisted(() => ({
  submitStockLog: vi.fn(async () => ({ status: "saved" })),
  stockHistory: vi.fn(async () => ({ rows: [], hasMore: false })),
  stockLogs: vi.fn(async () => []),
  stockLogLines: vi.fn(async () => ({ lines: [], hasMore: false })),
  thisWeeksLog: vi.fn(async () => ({})),
  lastMapping: vi.fn(async () => null),
  stockCatalog: vi.fn(async () => []),
  currentLogFor: vi.fn(async () => null),
}));
vi.mock("@/lib/current-member");
vi.mock("@/lib/stock/report", () => ({ submitStockLog: stock.submitStockLog }));
vi.mock("@/lib/stock/history", () => stock);
vi.mock("@/lib/stock/stock-logs", () => stock);
vi.mock("@/lib/store-settings", () => ({ storeTimezone: vi.fn(async () => "America/New_York") }));

import type { Switch } from "@/lib/access/switches";
import { guardFor, memberWith } from "@/lib/access/test-guard";
import * as currentMember from "@/lib/current-member";

import { currentLogForAction, stockHistoryAction, stockLogLinesAction, stockLogSetupAction, stockLogsAction, submitStockLogAction } from "./actions";

let who = memberWith("store_a", ["view"]);
const as = (...switches: Switch[]) => {
  who = memberWith("store_a", switches);
};
beforeEach(() => {
  vi.clearAllMocks();
  as("view");
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => who));
});

const id = randomUUID();

describe("stock log actions", () => {
  it("refuses an upload without stock.report and writes nothing", async () => {
    as("view", "products.edit");
    expect(await submitStockLogAction({})).toEqual({ status: "forbidden" });
    expect(stock.submitStockLog).not.toHaveBeenCalled();
  });

  it("uploads for a holder, as the session's store and person", async () => {
    as("view", "stock.report");
    await submitStockLogAction({ any: "thing" });
    expect(stock.submitStockLog).toHaveBeenCalledWith("store_a", { userId: "member-123", name: "Test User" }, { any: "thing" });
  });

  it("lets anyone with view read, and refuses a bad id", async () => {
    expect(await stockHistoryAction(id)).not.toBeNull();
    expect(await stockLogsAction()).toEqual([]);
    expect(await stockLogLinesAction(id, "navy")).not.toBeNull();
    expect(await stockLogSetupAction()).not.toBeNull();
    expect(await currentLogForAction("2026-11-23")).toBeNull();
    expect(await stockHistoryAction("nope")).toBeNull();
    expect(await stockLogLinesAction("nope")).toBeNull();
  });
});
