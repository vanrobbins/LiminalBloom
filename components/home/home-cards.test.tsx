import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeData } from "@/lib/home/types";
import type { MyDayHub } from "@/lib/my-day/queries";

const mocks = vi.hoisted(() => ({ forMe: [] as unknown[], data: {} as HomeData, shown: [] as string[], switches: [] as string[] }));

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/lib/current-member", () => ({ requireMember: async () => ({ id: "m", user: { id: "u", email: "u@x.co" }, switches: mocks.switches }) }));
vi.mock("@/lib/home/load", () => ({ loadHome: async () => mocks.data }));
vi.mock("@/lib/invitations/for-me", () => ({ invitationsForMe: async () => mocks.forMe }));
vi.mock("@/app/invite/[id]/actions", () => ({ acceptInvitationAction: vi.fn(), declineInvitationAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/home/cards", () => ({ shownCards: () => mocks.shown }));

import { HomeCards } from "./home-cards";

const NO_DAY: MyDayHub = { today: "2026-12-05", window: "none", blocks: [], unscheduled: 0 };
const A_DAY: MyDayHub = { today: "2026-12-05", window: "during", blocks: [{ id: "b1", startsAt: 420, endsAt: 510, label: "Denim refold", others: ["Jo"], wholeTeam: false, openTasks: 2, now: true }], unscheduled: 0 };

beforeEach(() => {
  mocks.data = {};
  mocks.forMe = [];
  mocks.shown = [];
  mocks.switches = [];
});

describe("HomeCards", () => {
  it("says so in one calm line when no card has anything to show", async () => {
    render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.getByText("Nothing needs you right now.")).toBeInTheDocument();
  });

  it("does not show the calm line when a card is shown", async () => {
    mocks.shown = ["published"];
    render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.queryByText("Nothing needs you right now.")).toBeNull();
  });

  it("renders each shown card from its slice of the data, in the order given", async () => {
    mocks.data = {
      planograms: { rows: [{ fixtureId: "f1", name: "Front", typeLabel: "Rack", publishedVersion: null, publishedAt: null, hasDraft: true, dueDate: null, overdue: false }], total: 1, today: "2026-11-16" },
      notPlaced: { products: 2, fixtures: 0 },
      published: [{ fixtureId: "f1", fixtureName: "Front", version: 1, publisherName: "Ana", publishedAt: new Date("2026-11-15T18:00:00Z") }],
    };
    mocks.shown = ["planograms", "notPlaced", "published"];
    render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Planograms to finish", "Not placed yet", "Recently published"]);
  });

  it("renders Your tasks and Team tasks in the order given, from their own data", async () => {
    const t = { id: "00000000-0000-4000-8000-000000000001", title: "Fold denim", note: null, state: "not_started" as const, dueDate: null, startedAt: null, completedAt: null, completedByName: null, setVersion: null, createdByName: "Jo", createdAt: new Date(0), version: 1, assigneeId: null, assigneeName: null, leftStore: false, planogramId: null, adjustmentId: null, fixtureId: null, fixtureName: null, floor: null };
    mocks.data = { yourTasks: { rows: [t], total: 1, today: "2026-12-03" }, teamTasks: { rows: [t], total: 1, overdue: 0, unassigned: 1, today: "2026-12-03" } };
    mocks.shown = ["yourTasks", "teamTasks"];
    render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Your tasks", "Team tasks"]);
  });

  it("a Quick Adjust draft row opens the adjust page for a drafter and the planogram for a publisher who can't draft", async () => {
    const adjusting = { fixtureId: "f1", name: "Front", typeLabel: "Rack", publishedVersion: 2, publishedAt: null, hasDraft: false, dueDate: null, overdue: false, adjustment: "draft" as const };
    mocks.data = { planograms: { rows: [adjusting], total: 1, today: "2026-11-16" } };
    mocks.shown = ["planograms"];
    mocks.switches = ["planograms.draft"];
    const { unmount } = render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.getByRole("link", { name: /^Front/ })).toHaveAttribute("href", "/planograms/f1/adjust");
    unmount();
    mocks.switches = ["planograms.publish"];
    render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.getByRole("link", { name: /^Front/ })).toHaveAttribute("href", "/planograms/f1");
  });

  it("renders Sold out on display from its slice, between Planograms to finish and Not placed yet", async () => {
    mocks.data = {
      planograms: { rows: [{ fixtureId: "f1", name: "Front", typeLabel: "Rack", publishedVersion: null, publishedAt: null, hasDraft: true, dueDate: null, overdue: false }], total: 1, today: "2026-11-16" },
      soldOut: { products: 2 },
      notPlaced: { products: 2, fixtures: 0 },
    };
    mocks.shown = ["planograms", "soldOut", "notPlaced"];
    render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Planograms to finish", "Sold out on display", "Not placed yet"]);
  });

  it("renders the store and team cards from their slices", async () => {
    mocks.data = {
      setup: [{ key: "team", label: "Invite your team", href: "/store" }],
      invitations: [{ id: "i1", email: "ana@example.test", roleName: "Sales Associate", state: "pending", expiresAt: new Date("2026-11-20T18:00:00Z") }],
      changes: [{ id: "c1", text: "Van removed Lee", at: new Date("2026-11-15T18:00:00Z") }],
    };
    mocks.shown = ["setup", "invitations", "changes"];
    render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Set up the store", "Invitations waiting", "Recent changes"]);
  });

  it("never prints an email when the data carries no invitations", async () => {
    mocks.data = { changes: [{ id: "c1", text: "Van removed Lee", at: new Date("2026-11-15T18:00:00Z") }] };
    mocks.shown = ["invitations", "changes"];
    const { container } = render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.queryByRole("heading", { name: "Invitations waiting" })).toBeNull();
    expect(container.textContent).not.toContain("@");
  });

  it("puts Invitations for you first and drops the calm line when only it has something", async () => {
    const row = (n: number) => ({ id: "i" + n, kind: "store", placeName: "Store " + n, roleName: "Associate", inviterName: "Ana", expiresAt: "2026-11-20T18:00:00.000Z" });
    mocks.forMe = [row(1)];
    const { unmount } = render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.queryByText("Nothing needs you right now.")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Invitations for you" })).toBeInTheDocument();
    unmount();
    mocks.shown = ["published"];
    mocks.data = { published: [{ fixtureId: "f1", fixtureName: "Front", version: 1, publisherName: "Ana", publishedAt: new Date("2026-11-15T18:00:00Z") }] };
    mocks.forMe = [1, 2, 3, 4, 5, 6, 7].map(row);
    render(await HomeCards({ myDay: NO_DAY }));
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Invitations for you", "Recently published"]);
    expect(screen.getAllByRole("button", { name: /^Accept / })).toHaveLength(5);
    expect(screen.getByRole("link", { name: "All invitations, 2 more" })).toHaveAttribute("href", "/account#invitations");
  });

  it("draws My Day from the prop, and leaves it out when VM view lifted it", async () => {
    mocks.shown = ["myDay"];
    const { unmount } = render(await HomeCards({ myDay: A_DAY }));
    expect(screen.getByRole("heading", { level: 2, name: "My Day" })).toBeInTheDocument();
    unmount();
    render(await HomeCards({ myDay: A_DAY, lifted: true }));
    expect(screen.queryByRole("heading", { level: 2, name: "My Day" })).toBeNull();
  });
});
