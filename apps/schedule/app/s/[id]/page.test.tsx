import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), planAccess: vi.fn(), run: vi.fn(), notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }), planRow: vi.fn() }));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/lib/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/components/plan-screen", () => ({ PlanScreen: () => null }));
vi.mock("@liminal-bloom/scheduler/plans", () => ({ planAccess: mocks.planAccess }));
vi.mock("@liminal-bloom/scheduler/server", () => ({ loadWeekQueries: () => ({ queries: ["q"], toWeek: () => ({ start: "2026-12-07", days: [], categories: [] }) }) }));
vi.mock("@/lib/plan-today", () => ({ planToday: () => "2026-12-09" }));
vi.mock("@/lib/plan-deps", () => ({ planDeps: (...a: unknown[]) => ({ run: mocks.run, a }) }));
vi.mock("@/lib/db", () => {
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.from = () => chain;
  chain.where = () => Object.assign(Promise.resolve(mocks.planRow()), { orderBy: () => ({ limit: () => "recent" }) });
  return { getDb: () => chain };
});

import PlanPage from "./page";

type Element = { props: Record<string, unknown> };
const open = async (search: Record<string, string> = {}) =>
  (await PlanPage({ params: Promise.resolve({ id: "p1" }), searchParams: Promise.resolve(search) })) as unknown as { props: { children: Element[] } };
const screen = (tree: { props: { children: Element[] } }) => tree.props.children[1].props;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ user: { id: "u1", name: "Vee", email: "v@x" } });
  mocks.planRow.mockReturnValue([{ name: "Holiday", timeZone: "UTC" }]);
  mocks.run.mockResolvedValue([[], [{ id: "d1", day: "2026-12-01" }]]);
});

describe("/s/[id]", () => {
  it("404s when the person has no access", async () => {
    mocks.planAccess.mockResolvedValue(null);
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.run).not.toHaveBeenCalled();
  });

  it("is read-only for a viewer, with no Copy from list", async () => {
    mocks.planAccess.mockResolvedValue("viewer");
    const props = screen(await open());
    expect(props).toMatchObject({ canEdit: false, recent: [], planId: "p1", today: "2026-12-09" });
  });

  it("gives an editor the controls and the recent days", async () => {
    mocks.planAccess.mockResolvedValue("editor");
    const props = screen(await open({ view: "day", day: "2026-12-10" }));
    expect(props).toMatchObject({ canEdit: true, view: "day", date: "2026-12-10" });
    expect(props.recent).toEqual([{ id: "d1", day: "2026-12-01" }]);
  });
});
