import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), attach: vi.fn(), listPlans: vi.fn(), order: [] as string[] }));

vi.mock("@/lib/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/attach", () => ({ attachWaitingShares: mocks.attach }));
vi.mock("@/lib/db", () => ({ getDb: () => "db" }));
vi.mock("@/components/new-plan-sheet", () => ({ NewPlanSheet: () => null }));
vi.mock("@/components/plan-list", () => ({ PlanList: () => null }));
vi.mock("@liminal-bloom/scheduler/plans", () => ({ listPlans: mocks.listPlans }));

import Home from "./page";

describe("/", () => {
  it("attaches the waiting shares for the signed-in person before listing their schedules", async () => {
    const user = { id: "u1", emailVerified: true };
    mocks.requireUser.mockResolvedValue({ user });
    mocks.attach.mockImplementation(async () => void mocks.order.push("attach"));
    mocks.listPlans.mockImplementation(async () => (mocks.order.push("list"), []));
    await Home();
    expect(mocks.attach).toHaveBeenCalledWith(user);
    expect(mocks.order).toEqual(["attach", "list"]);
  });
});
