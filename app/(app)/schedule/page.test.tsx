import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const member = vi.hoisted(() => ({ activeStoreId: "s1", user: { id: "u1", name: "Vee", email: "v@x" } }));
const edit = vi.hoisted(() => ({ value: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@liminal-bloom/ui/use-media-query", () => ({ PHONE_QUERY: "phone", useMediaQuery: () => false }));
vi.mock("@/app/(app)/schedule/actions", () => ({ saveDay: vi.fn(), createDay: vi.fn(), deleteDay: vi.fn(), saveCategories: vi.fn() }));
vi.mock("@/lib/current-member", () => ({ requireSwitch: vi.fn(async () => member), can: (_m: unknown, s: string) => (s === "schedule.edit" ? edit.value : false) }));
vi.mock("@/lib/store-settings", () => ({ storeTimezone: vi.fn(async () => "America/New_York") }));
vi.mock("@/lib/time/format", () => ({ storeToday: () => "2026-12-09" }));
const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/schedule/load", () => ({ loadSchedule: load }));

import { day, week } from "../../../packages/scheduler/src/react/test-schedule";

import SchedulePage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  load.mockImplementation(async (_m: unknown, _a: string, _t: string, canEdit: boolean) => ({ week: week([day()]), taskSource: { tasks: [], canLink: canEdit }, coverage: canEdit ? { tasks: [], planograms: [] } : null, recent: [] }));
});

const open = async (search = {}) => render(await SchedulePage({ searchParams: Promise.resolve(search) }));

describe("/schedule", () => {
  it("is read-only for a member with only view", async () => {
    edit.value = false;
    await open({ view: "day" });
    expect(load).toHaveBeenCalledWith(member, "2026-12-09", "2026-12-09", false);
    expect(screen.getByText("Block 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More for the schedule" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add / })).not.toBeInTheDocument();
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });

  it("gives an editor the menu and the save state", async () => {
    edit.value = true;
    await open({ view: "day" });
    expect(screen.getByRole("button", { name: "More for the schedule" })).toBeInTheDocument();
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("anchors the week on ?week= and ignores a bad date", async () => {
    edit.value = false;
    await open({ week: "2026-12-21" });
    expect(load).toHaveBeenLastCalledWith(member, "2026-12-21", "2026-12-09", false);
    await open({ week: "nonsense" });
    expect(load).toHaveBeenLastCalledWith(member, "2026-12-09", "2026-12-09", false);
  });
});
