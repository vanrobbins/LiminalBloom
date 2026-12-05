import { render as renderIn, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ value: false }));
vi.mock("@liminal-bloom/ui/use-media-query", () => ({ PHONE_QUERY: "phone", useMediaQuery: () => phone.value }));

import type { Category, Day, ScheduleTaskSource } from "@liminal-bloom/scheduler/model";

import { BlockSheet, ScheduleHostProvider, type BlockTarget, type ScheduleActions } from "@liminal-bloom/scheduler/react";

import { TaskLinks } from "./task-links";

const actions = {} as ScheduleActions;
const Host = ({ children }: { children: React.ReactNode }) => (
  <ScheduleHostProvider actions={actions} renderTaskLinks={(p) => <TaskLinks {...p} />}>
    {children}
  </ScheduleHostProvider>
);
const render = (ui: React.ReactElement) => renderIn(ui, { wrapper: Host });

const cats: Category[] = [{ id: "k1", name: "Connect", hue: 210, position: 0, version: 1 }];
const person = (id: string, name: string, arrivesAt: number | null = null) => ({ id, name, roleLabel: null, userId: null, arrivesAt, position: 0 });
const slots = [0, 1, 2, 3].map((i) => ({ id: `t${i + 1}`, startsAt: 420 + 30 * i, endsAt: 450 + 30 * i }));
const baseDay = (): Day => ({
  id: "d", day: "2026-12-09", version: 1, priorities: null, slots,
  people: [person("a", "Ann"), person("b", "Bo"), person("c", "Cy", 480)],
  blocks: [
    { id: "x", startSlotId: "t1", span: 1, label: "Set", note: null, categoryId: "k1", wholeTeam: false, personIds: ["a"] },
    { id: "y", startSlotId: "t1", span: 1, label: "Other", note: null, categoryId: null, wholeTeam: false, personIds: ["b"] },
  ],
  links: [],
});
const tasks = [
  { id: "k", title: "Fold tables", assigneeName: "Ann", dueDate: "2026-12-10", status: "not_started", forText: null },
  { id: "m", title: "Mirror", assigneeName: "Zed", dueDate: null, status: "overdue", forText: null },
];
const source: ScheduleTaskSource = { tasks, canLink: true };

function show(target: BlockTarget, { day = baseDay(), canEdit = true, src = source } = {}) {
  const onClose = vi.fn();
  const edit = vi.fn((op: (d: Day) => ReturnType<typeof import("@liminal-bloom/scheduler/ops").addBlock>) => op(day));
  render(<BlockSheet target={target} day={day} categories={cats} editor={{ edit }} taskSource={src} scheduled={new Set()} canEdit={canEdit} onClose={onClose} />);
  return { onClose, edit, day };
}

beforeEach(() => {
  phone.value = false;
});

describe("BlockSheet", () => {
  it("disables people who are busy or not in yet, with the reason", () => {
    show({ blockId: "x" });
    expect(screen.getByRole("checkbox", { name: /Bo/ })).toBeDisabled();
    expect(screen.getByText("Bo is already in a block at 7:00 AM.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Cy/ })).toBeDisabled();
    expect(screen.getByText("Cy arrives at 8:00 AM.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Ann" })).toBeChecked();
  });

  it("shows the length with its time range and caps it at the times left", async () => {
    show({ blockId: "x" });
    expect(screen.getByText("1 time")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "More length" }));
    expect(screen.getByText("7:00–8:00 AM")).toHaveClass("whitespace-nowrap");
    expect(screen.getByRole("group", { name: "Length" })).toHaveTextContent("2 times · 7:00–8:00 AM");
    await userEvent.selectOptions(screen.getByLabelText("Starts"), "t4");
    expect(screen.getByText("1 time")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More length" })).toBeDisabled();
  });

  it("applies every change as one editor op on Done, moving the block", async () => {
    const { edit, onClose } = show({ blockId: "x" });
    await userEvent.clear(screen.getByLabelText("Label"));
    await userEvent.type(screen.getByLabelText("Label"), "Refold");
    await userEvent.selectOptions(screen.getByLabelText("Starts"), "t2");
    await userEvent.click(screen.getByRole("button", { name: "Link a task" }));
    await userEvent.click(screen.getByRole("button", { name: /Fold tables/ }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(edit).toHaveBeenCalledTimes(1);
    const result = edit.mock.results[0].value;
    expect(result.ok).toBe(true);
    expect(result.day.blocks[0]).toMatchObject({ label: "Refold", startSlotId: "t2" });
    expect(result.day.links).toEqual([{ blockId: "x", taskId: "k" }]);
    expect(onClose).toHaveBeenCalled();
  });

  it("adds a new block for the person and time it was opened at", async () => {
    const { edit } = show({ personId: "b", slotId: "t3" });
    expect(screen.getByRole("checkbox", { name: /Bo/ })).toBeChecked();
    await userEvent.type(screen.getByLabelText("Label"), "Connect");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    const added = edit.mock.results[0].value.day.blocks.at(-1);
    expect(added).toMatchObject({ label: "Connect", startSlotId: "t3", span: 1, personIds: ["b"] });
  });

  it("keeps the sheet open and says why when the day refuses", async () => {
    const { edit, onClose } = show({ personId: "b", slotId: "t3" });
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(edit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Give the block a label.");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("lists linked tasks, unlinks, and says when the assignee isn't in the block", async () => {
    const day = baseDay();
    day.links = [{ blockId: "x", taskId: "m" }];
    const { edit } = show({ blockId: "x" }, { day });
    expect(screen.getByText("Zed isn't in this block")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Unlink Mirror" }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(edit.mock.results[0].value.day.links).toEqual([]);
  });

  it("puts the Not scheduled yet group first in the picker", async () => {
    show({ blockId: "x" });
    await userEvent.click(screen.getByRole("button", { name: "Link a task" }));
    expect(screen.getByRole("group", { name: "Not scheduled yet" })).toHaveTextContent("Fold tables");
  });

  it("hides the Tasks section's Link control without permission to link", () => {
    show({ blockId: "x" }, { src: { tasks, canLink: false } });
    expect(screen.queryByRole("button", { name: "Link a task" })).not.toBeInTheDocument();
  });

  it("deletes a block after a confirm that focuses Cancel", async () => {
    const { edit, onClose } = show({ blockId: "x" });
    await userEvent.click(screen.getByRole("button", { name: "Delete block" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Delete block" }));
    expect(edit).toHaveBeenCalledTimes(1);
    expect(edit.mock.results[0].value.day.blocks.map((b: { id: string }) => b.id)).toEqual(["y"]);
    expect(onClose).toHaveBeenCalled();
  });

  it("is read only for someone who can't edit", () => {
    show({ blockId: "x" }, { canEdit: false });
    expect(screen.queryByLabelText("Label")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    expect(screen.getByText("7:00–7:30 AM")).toBeInTheDocument();
    expect(screen.getByText("Ann")).toBeInTheDocument();
  });
});
