import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/current-member", () => ({ requireMember: vi.fn(async () => ({ activeStoreId: "s1", user: { id: "u1", name: "Vee", email: "v@x.test" } })) }));
vi.mock("@/lib/store-settings", () => ({ storeTimezone: vi.fn(async () => "America/New_York") }));
vi.mock("@/lib/time/format", () => ({ storeToday: () => "2026-12-09" }));
const hub = vi.hoisted(() => vi.fn());
vi.mock("@/lib/my-day/queries", () => ({ myDayHub: hub }));
vi.mock("@/components/home/home-cards", () => ({ HomeCards: ({ lifted }: { lifted: boolean }) => <p>cards {String(lifted)}</p> }));
vi.mock("@/components/home/home-search", () => ({ HomeSearch: () => <p>search</p> }));
vi.mock("@/components/home/floor-vm-toggle", () => ({ FloorVmToggle: () => <p>toggle</p> }));
vi.mock("@/components/home/my-day-card", () => ({ MyDayCard: () => <p>my day card</p> }));

import HomePage from "./page";

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

describe("Hub", () => {
  it("falls back to Floor with no toggle when the My Day read fails", async () => {
    hub.mockRejectedValue(new Error("db down"));
    render(await HomePage({ searchParams: Promise.resolve({ view: "vm" }) }));
    expect(screen.getByText("cards false")).toBeInTheDocument();
    expect(screen.queryByText("toggle")).toBeNull();
    expect(screen.queryByText("my day card")).toBeNull();
  });
});
