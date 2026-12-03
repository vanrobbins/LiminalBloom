import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ createTaskAction: vi.fn(), updateTaskAction: vi.fn() }));
vi.mock("@/app/(app)/tasks/actions", () => actions);

import type { LinkChoice, Person } from "@/lib/tasks/types";

import { TaskForm, type TaskFormValue } from "./task-form";

beforeEach(() => {
  vi.clearAllMocks();
  actions.createTaskAction.mockResolvedValue({ status: "saved", id: "new-id" });
  actions.updateTaskAction.mockResolvedValue({ status: "saved" });
});

const people: Person[] = [{ userId: "u1", name: "Sam Lee" }, { userId: "u2", name: "Ana Brown" }];
const choices: LinkChoice[] = [{ planogramId: "p1", fixtureId: "f1", name: "Table 1", publishedVersion: 4, dueDate: "2026-12-12", adjustmentId: null }];
const blank: TaskFormValue = { title: "", note: "", link: null, assigneeId: null, dueDate: "" };

const form = (initial: TaskFormValue = blank, extra: Partial<React.ComponentProps<typeof TaskForm>> = {}) => {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  render(<TaskForm people={people} choices={choices} viewerId="u1" initial={initial} onSaved={onSaved} onCancel={onCancel} {...extra} />);
  return { onSaved, onCancel };
};

describe("TaskForm", () => {
  it("starts from a prefill: the link, the title and the due date from the planogram", () => {
    form({ title: "Set Table 1 to Version 4", note: "", link: { planogramId: "p1", adjustmentId: null }, assigneeId: null, dueDate: "2026-12-12" });
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Set Table 1 to Version 4");
    expect(screen.getByRole("button", { name: "For Planogram: Table 1" })).toBeInTheDocument();
    expect(screen.getByLabelText("Due date")).toHaveValue("2026-12-12");
  });

  it("asks for a title in words and sends nothing", async () => {
    form();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Give the task a title.")).toBeInTheDocument();
    expect(actions.createTaskAction).not.toHaveBeenCalled();
  });

  it("refuses a title over 120 characters and a note over 500", async () => {
    form({ ...blank, title: "x".repeat(121), note: "y".repeat(501) });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Keep the title under 120 characters.")).toBeInTheDocument();
    expect(screen.getByText("Keep the note under 500 characters.")).toBeInTheDocument();
    expect(actions.createTaskAction).not.toHaveBeenCalled();
  });

  it("saves through the create action with what was typed, a blank note as null and no date as null", async () => {
    const { onSaved } = form();
    await userEvent.type(screen.getByRole("textbox", { name: "Title" }), "  Refold denim  ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("new-id"));
    expect(actions.createTaskAction).toHaveBeenCalledWith({ title: "  Refold denim  ", note: "", link: null, assigneeId: null, dueDate: null });
  });

  it("shows the server's refusal in words and stays open", async () => {
    actions.createTaskAction.mockResolvedValue({ status: "refused", message: "That person isn't in this store." });
    const { onSaved } = form({ ...blank, title: "Do it", assigneeId: "u2" });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That person isn't in this store.");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("edits through the update action pinned to the version it read", async () => {
    const { onSaved } = form({ ...blank, title: "Old" }, { editing: { id: "t1", version: 5, savedLink: null, savedAssignee: null } });
    await userEvent.type(screen.getByRole("textbox", { name: "Title" }), " again");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("t1"));
    expect(actions.updateTaskAction).toHaveBeenCalledWith({ title: "Old again", note: "", link: null, assigneeId: null, dueDate: null, id: "t1", expectedVersion: 5 });
    expect(actions.createTaskAction).not.toHaveBeenCalled();
  });

  it("Cancel leaves without saving", async () => {
    const { onCancel } = form({ ...blank, title: "Half done" });
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    expect(actions.createTaskAction).not.toHaveBeenCalled();
  });

  it("clears the due date with the Clear button", async () => {
    form({ ...blank, title: "T", dueDate: "2026-12-12" });
    await userEvent.click(screen.getByRole("button", { name: "Clear due date" }));
    expect(screen.getByLabelText("Due date")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Clear due date" })).not.toBeInTheDocument();
  });
});
