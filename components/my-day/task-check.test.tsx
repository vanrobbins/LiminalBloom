import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
const complete = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/(app)/tasks/actions", () => ({ completeTaskAction: complete }));

import { linked, task } from "@/components/tasks/test-task";

import { TaskCheck } from "./task-check";

const show = (t = task({ assigneeId: "u1" }), viewerId = "u1", canManage = false) =>
  render(<TaskCheck item={{ task: t, location: null }} today="2026-12-09" viewerId={viewerId} canManage={canManage} />);
const box = () => screen.getByRole("checkbox", { hidden: true });
beforeEach(() => {
  router.refresh.mockReset();
  complete.mockReset().mockResolvedValue({ status: "saved" });
});

describe("TaskCheck", () => {
  it("is enabled for the viewer's own task", () => {
    show();
    expect(box()).toBeEnabled();
  });

  it("is disabled for another's task, with the reason in words", () => {
    show(task({ assigneeId: "u2", assigneeName: "Jo Lee" }));
    expect(box()).toBeDisabled();
    expect(box()).toHaveAccessibleDescription("Jo's task");
  });

  it("reads an assignee who left the store as Unassigned", () => {
    show(task({ assigneeId: "u2", assigneeName: "Jo Lee", leftStore: true }));
    expect(box()).toHaveAccessibleDescription("Unassigned");
  });

  it("is enabled for another's task with tasks.manage", () => {
    show(task({ assigneeId: "u2" }), "u1", true);
    expect(box()).toBeEnabled();
  });

  it("an unassigned task is tickable only with tasks.manage", () => {
    const { unmount } = show(task());
    expect(box()).toBeDisabled();
    expect(screen.getByText("Unassigned")).toBeInTheDocument();
    unmount();
    show(task(), "u1", true);
    expect(box()).toBeEnabled();
  });

  it("a complete task shows ticked and cannot be unticked", () => {
    show(task({ assigneeId: "u1", state: "complete" }));
    expect(box()).toBeChecked();
    expect(box()).toBeDisabled();
  });

  it("ticking asks first, with Cancel focused, and does not complete yet", async () => {
    show();
    await userEvent.click(box());
    expect(await screen.findByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(complete).not.toHaveBeenCalled();
    expect(box()).not.toBeChecked();
  });

  it("confirming completes with the published version and refreshes", async () => {
    show(linked({ assigneeId: "u1" }));
    await userEvent.click(box());
    await userEvent.click(await screen.findByRole("button", { name: "Mark complete" }));
    expect(complete).toHaveBeenCalledWith({ id: expect.any(String), expectedPublished: 4 });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("a refusal stays in the dialog and the box stays unticked", async () => {
    complete.mockResolvedValue({ status: "refused", message: "Nothing is published yet." });
    show();
    await userEvent.click(box());
    await userEvent.click(await screen.findByRole("button", { name: "Mark complete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing is published yet.");
    expect(box()).not.toBeChecked();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
