import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const member = vi.hoisted(() => ({ activeStoreId: "s1", user: { id: "u1", name: "Vee" }, switches: ["view"] }));
vi.mock("@/lib/current-member", () => ({ requireSwitch: vi.fn(async () => member) }));
vi.mock("@/lib/store-settings", () => ({ storeTimezone: vi.fn(async () => "America/New_York") }));
vi.mock("@/lib/time/format", () => ({ storeToday: () => "2026-12-09" }));
vi.mock("@liminal-bloom/scheduler/time", async (orig) => ({ ...(await orig<object>()), nowMinutes: () => 600 }));
const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/my-day/queries", () => ({ loadMyDay: load }));

import MyDayPage from "./page";

const off = { day: "2026-12-09", today: "2026-12-09", onDay: false, priorities: null, arrivesAt: null, coworkers: [], wholeTeam: false, blocks: [], next: null, unscheduled: [] };
beforeEach(() => load.mockReset().mockResolvedValue(off));
const open = async (search = {}) => render(await MyDayPage({ searchParams: Promise.resolve(search) }));

describe("/my-day", () => {
  it("renders for a viewer who is not on the day", async () => {
    await open();
    expect(screen.getByText("You're not on the VM schedule today.")).toBeInTheDocument();
  });

  it("reads only the session user, today by default, with store now", async () => {
    await open();
    expect(load).toHaveBeenCalledWith("s1", { id: "u1", name: "Vee" }, "2026-12-09", "2026-12-09", 600);
  });

  it("ignores extreme years in ?day=", async () => {
    await open({ day: "9999-12-25" });
    expect(load).toHaveBeenLastCalledWith("s1", { id: "u1", name: "Vee" }, "2026-12-09", "2026-12-09", 600);
  });

  it("takes ?day= and ignores junk, and no param picks a person", async () => {
    await open({ day: "2026-12-12", user: "someone-else" });
    expect(load).toHaveBeenLastCalledWith("s1", { id: "u1", name: "Vee" }, "2026-12-12", "2026-12-09", 600);
    await open({ day: "junk" });
    expect(load).toHaveBeenLastCalledWith("s1", { id: "u1", name: "Vee" }, "2026-12-09", "2026-12-09", 600);
  });
});
