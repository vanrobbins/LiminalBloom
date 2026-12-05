import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
const phone = vi.hoisted(() => ({ value: false }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "phone", useMediaQuery: () => phone.value }));
vi.mock("@/app/(app)/schedule/actions", () => ({ saveDay: vi.fn(), createDay: vi.fn(), deleteDay: vi.fn(), saveCategories: vi.fn() }));

import { deleteBlock } from "@liminal-bloom/scheduler/ops";

import { ScheduleScreen, type SheetContext } from "./schedule-screen";
import { day, TODAY, week } from "./test-schedule";

beforeEach(() => {
  vi.clearAllMocks();
  phone.value = false;
});

const base = { today: TODAY, view: "week" as const, date: TODAY, canEdit: true, taskSource: { tasks: [], canLink: true }, coverage: null, recent: [], canManageTasks: true, userId: "u1" };

describe("ScheduleScreen", () => {
  it("shows the week board with Week | Day and moves between weeks through the address", async () => {
    render(<ScheduleScreen {...base} week={week()} />);
    expect(screen.getByRole("group", { name: "View" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Dec 7–Dec 13" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(router.push).toHaveBeenCalledWith("/schedule?week=2026-12-14");
    await userEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(router.push).toHaveBeenLastCalledWith(`/schedule?week=2026-12-07&view=day&day=${TODAY}`);
  });

  it("links the Day view to My Day only when the viewer is on the shown day", () => {
    const mine = day(TODAY);
    mine.people = [{ ...mine.people[0], userId: "u1" }];
    const { unmount } = render(<ScheduleScreen {...base} view="day" date={TODAY} week={week([mine])} />);
    expect(screen.getByRole("link", { name: "My Day" })).toHaveAttribute("href", `/my-day?day=${TODAY}`);
    unmount();
    render(<ScheduleScreen {...base} view="day" date={TODAY} week={week([day(TODAY)])} />);
    expect(screen.queryByRole("link", { name: "My Day" })).not.toBeInTheDocument();
  });

  it("opens the Day view from a board header", async () => {
    render(<ScheduleScreen {...base} week={week()} />);
    await userEvent.click(screen.getByRole("button", { name: "Wed, Dec 9" }));
    expect(router.push).toHaveBeenCalledWith("/schedule?week=2026-12-07&view=day&day=2026-12-09");
  });

  it("shows day buttons and no Week control on a phone, and the day's blocks", () => {
    phone.value = true;
    render(<ScheduleScreen {...base} week={week()} />);
    expect(screen.queryByRole("group", { name: "View" })).not.toBeInTheDocument();
    const days = screen.getByRole("group", { name: "Day" });
    expect(within(days).getAllByRole("button")).toHaveLength(7);
    expect(within(days).getByRole("button", { name: /Wed 9/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Block 1")).toBeInTheDocument();
  });

  it("offers New day on an empty day, with Copy from and Blocks too", async () => {
    const { createDay } = await import("@/app/(app)/schedule/actions");
    vi.mocked(createDay).mockResolvedValue({ ok: true, dayId: "d", version: 1 });
    render(<ScheduleScreen {...base} view="day" date="2026-12-10" week={week()} recent={[{ id: "11111111-1111-4111-8111-111111111111", day: "2026-12-08" }]} />);
    expect(screen.getByText("No VM time on Thu, Dec 10.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Copy from…" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Blocks too" }));
    await userEvent.click(screen.getByRole("button", { name: "Copy day" }));
    expect(createDay).toHaveBeenCalledWith({ day: "2026-12-10", copyFrom: "11111111-1111-4111-8111-111111111111", blocksToo: true });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("starts a blank day", async () => {
    const { createDay } = await import("@/app/(app)/schedule/actions");
    vi.mocked(createDay).mockResolvedValue({ ok: true, dayId: "d", version: 1 });
    render(<ScheduleScreen {...base} view="day" date="2026-12-10" week={week()} />);
    expect(screen.queryByRole("button", { name: "Copy from…" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start blank" }));
    expect(createDay).toHaveBeenCalledWith({ day: "2026-12-10", blocksToo: false });
  });

  it("is read-only for a reader: no New day, no menu, no save state", () => {
    render(<ScheduleScreen {...base} canEdit={false} view="day" date="2026-12-10" week={week()} />);
    expect(screen.getByText("No VM time on Thu, Dec 10.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start blank" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More for the schedule" })).not.toBeInTheDocument();
  });

  it("asks before deleting a day, Cancel first and focused", async () => {
    const { deleteDay } = await import("@/app/(app)/schedule/actions");
    vi.mocked(deleteDay).mockResolvedValue({ ok: true });
    render(<ScheduleScreen {...base} view="day" week={week([day(TODAY, 2)])} />);
    await userEvent.click(screen.getByRole("button", { name: "More for the schedule" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete day" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Wed, Dec 9?" });
    expect(within(dialog).getByText(/Its 2 blocks and their task links go. Tasks stay./)).toBeInTheDocument();
    const buttons = within(dialog).getAllByRole("button").filter((b) => ["Cancel", "Delete day"].includes(b.textContent ?? ""));
    expect(buttons.map((b) => b.textContent)).toEqual(["Cancel", "Delete day"]);
    expect(buttons[0]).toHaveFocus();
    await userEvent.click(buttons[1]);
    expect(deleteDay).toHaveBeenCalledWith({ dayId: day().id, expectedVersion: 3 });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("deletes the day at the version and block count the editor holds, not the page's", async () => {
    const actions = await import("@/app/(app)/schedule/actions");
    vi.mocked(actions.saveDay).mockResolvedValue({ ok: true, version: 4 });
    vi.mocked(actions.deleteDay).mockResolvedValue({ ok: true });
    let editor: SheetContext["editor"] = null;
    render(<ScheduleScreen {...base} view="day" week={week([day(TODAY, 1)])} renderSheet={(c) => { editor = c.editor; return null; }} />);
    act(() => void editor!.edit((d) => deleteBlock(d, day().blocks[0].id)));
    await waitFor(() => expect(actions.saveDay).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "More for the schedule" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete day" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Wed, Dec 9?" });
    expect(within(dialog).getByText(/Its times and people go/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete day" }));
    expect(actions.deleteDay).toHaveBeenCalledWith({ dayId: day().id, expectedVersion: 4 });
  });

  it("hands the sheet seam what is open", async () => {
    const renderSheet = vi.fn(() => null);
    render(<ScheduleScreen {...base} view="day" week={week()} renderSheet={renderSheet} />);
    await userEvent.click(screen.getByRole("button", { name: /Block 1/ }));
    expect(renderSheet).toHaveBeenLastCalledWith(expect.objectContaining({ opening: { kind: "block", blockId: day().blocks[0].id }, canEdit: true }));
  });
});
