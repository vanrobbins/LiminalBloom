import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ startTaskAction: vi.fn(), completeTaskAction: vi.fn(), deleteTaskAction: vi.fn(), createTaskAction: vi.fn(), updateTaskAction: vi.fn() }));
vi.mock("@/app/(app)/tasks/actions", () => actions);
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
// jsdom has no layout: the dialog (not the phone sheet) is what renders.
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "phone", useMediaQuery: () => false }));

import { TaskSheet } from "./task-sheet";
import { linked, task, TODAY } from "./test-task";

beforeEach(() => {
  vi.clearAllMocks();
  actions.startTaskAction.mockResolvedValue({ status: "saved" });
  actions.completeTaskAction.mockResolvedValue({ status: "saved" });
});

const open = (t: ReturnType<typeof task>, who: { viewerId: string; canManage: boolean }) =>
  render(<TaskSheet task={t} today={TODAY} viewerId={who.viewerId} canManage={who.canManage} onClose={vi.fn()} />);
const mine = { viewerId: "u1", canManage: false };

describe("the task sheet, by who is looking", () => {
  it("gives the assignee Start and Mark complete, and no Edit or Delete", () => {
    open(task({ assigneeId: "u1", assigneeName: "Sam Lee" }), mine);
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark complete" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
  });

  it("gives a viewer who is neither the assignee nor a manager nothing to press", () => {
    open(task({ assigneeId: "u2", assigneeName: "Oli" }), mine);
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
    expect(screen.getByText("Oli")).toBeInTheDocument();
  });

  it("gives a manager Mark complete on anyone's task and the ⋯ with Delete task", async () => {
    open(task({ assigneeId: "u2", assigneeName: "Oli" }), { viewerId: "u1", canManage: true });
    expect(screen.getByRole("button", { name: "Mark complete" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Delete task" })).toBeInTheDocument();
  });

  it("leaves an unassigned task to a manager", () => {
    open(task(), mine);
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
  });

  it("offers a completed task nothing, and says how it ended", () => {
    open(task({ state: "complete", completedAt: new Date("2026-12-03T10:00:00Z"), completedByName: "Sam Lee", assigneeId: "u1", assigneeName: "Sam Lee" }), { viewerId: "u1", canManage: true });
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    expect(screen.getByText(/by Sam Lee/)).toBeInTheDocument();
  });

  it("hides Start on a task already started", () => {
    open(task({ assigneeId: "u1", assigneeName: "Sam", state: "in_progress", startedAt: new Date() }), mine);
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark complete" })).toBeInTheDocument();
  });
});

describe("the task sheet's words", () => {
  it("says the version isn't set on the floor yet beside an open linked task, and links to the planogram", () => {
    open(linked({ assigneeId: "u1", assigneeName: "Sam" }), mine);
    expect(screen.getByText("Version 4 isn't set on the floor yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Planogram: Table 1" })).toHaveAttribute("href", "/planograms/f1");
  });

  it("links a Quick Adjust task to the Quick Adjust page", () => {
    open(linked({ adjustmentId: "a1", floor: { kind: "adjustment", state: "published", set: null } }), mine);
    expect(screen.getByRole("link", { name: "Quick Adjust: Table 1" })).toHaveAttribute("href", "/planograms/f1/adjust");
  });

  it("says Left the store with the name for an assignee who left", () => {
    open(task({ assigneeId: "u9", assigneeName: "Sam Lee", leftStore: true }), mine);
    expect(screen.getByText("Unassigned. Left the store: Sam Lee")).toBeInTheDocument();
  });

  it("shows the set line when the floor has been set", () => {
    open(linked({ floor: { kind: "planogram", published: 4, set: { at: new Date("2026-12-03T10:00:00Z"), by: "Sam Lee" } } }), mine);
    expect(screen.getByText(/Set on the floor/)).toBeInTheDocument();
    expect(screen.getByText(/Sam Lee/)).toBeInTheDocument();
  });
});

describe("Start and Mark complete", () => {
  it("Start calls the action and refreshes; a refusal shows in words", async () => {
    open(task({ assigneeId: "u1", assigneeName: "Sam" }), mine);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(actions.startTaskAction).toHaveBeenCalledWith({ id: task().id });
    expect(router.refresh).toHaveBeenCalled();
    actions.startTaskAction.mockResolvedValue({ status: "refused", message: "Someone changed this task. Reload and try again." });
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Someone changed this task. Reload and try again.");
  });

  it("Mark complete asks first, with Cancel focused, naming the effect of a linked task", async () => {
    open(linked({ assigneeId: "u1", assigneeName: "Sam" }), mine);
    await userEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    const dialog = await screen.findByRole("dialog", { name: "Mark complete?", description: "Table 1 Version 4 will show as set on the floor." });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus());
    expect(actions.completeTaskAction).not.toHaveBeenCalled();
  });

  it("asks plainly for a plain task, completes on confirm and refreshes", async () => {
    open(task({ assigneeId: "u1", assigneeName: "Sam" }), mine);
    await userEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    expect(await screen.findByText("Mark complete?")).toBeInTheDocument();
    const confirm = screen.getAllByRole("button", { name: "Mark complete" }).at(-1)!;
    await userEvent.click(confirm);
    expect(actions.completeTaskAction).toHaveBeenCalledWith({ id: task().id, expectedPublished: null });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("sends the version the dialog named, so a newer publish is refused", async () => {
    open(linked({ assigneeId: "u1", assigneeName: "Sam" }), mine);
    await userEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Mark complete" }).at(-1)!);
    expect(actions.completeTaskAction).toHaveBeenCalledWith({ id: linked().id, expectedPublished: 4 });
  });

  it("keeps a refusal in the dialog, in words", async () => {
    actions.completeTaskAction.mockResolvedValue({ status: "refused", message: "Nothing is published on Table 1 yet, so it can't be set on the floor." });
    open(linked({ assigneeId: "u1", assigneeName: "Sam", floor: { kind: "planogram", published: null, set: null } }), mine);
    await userEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Mark complete" }).at(-1)!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing is published on Table 1 yet");
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("Delete task", () => {
  it("asks first with Cancel focused, then deletes pinned to the task's version", async () => {
    const onClose = vi.fn();
    render(<TaskSheet task={task({ version: 3 })} today={TODAY} viewerId="u1" canManage onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete task" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete task?" });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus());
    actions.deleteTaskAction.mockResolvedValue({ status: "saved" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete task" }));
    expect(actions.deleteTaskAction).toHaveBeenCalledWith({ id: task().id, expectedVersion: 3 });
    expect(onClose).toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe("Edit", () => {
  it("is for managers only and swaps the details for the form, with Cancel back", async () => {
    const { unmount } = open(task(), mine);
    expect(screen.queryByRole("button", { name: "Edit task" })).not.toBeInTheDocument();
    unmount();
    render(<TaskSheet task={task({ title: "Fold denim", note: "Front table" })} today={TODAY} viewerId="u1" canManage onClose={vi.fn()} people={[{ userId: "u1", name: "Sam Lee" }]} choices={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit task" }));
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Fold denim");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("Front table");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Edit task" })).toBeInTheDocument();
  });

  it("starts an assignee who left the store as unassigned, so Save is not refused for them", async () => {
    actions.updateTaskAction.mockResolvedValue({ status: "saved" });
    render(<TaskSheet task={task({ assigneeId: "u9", assigneeName: "Sam Lee", leftStore: true })} today={TODAY} viewerId="u1" canManage onClose={vi.fn()} people={[{ userId: "u1", name: "Ann" }]} choices={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit task" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(actions.updateTaskAction).toHaveBeenCalledWith(expect.objectContaining({ assigneeId: null }));
  });
});
