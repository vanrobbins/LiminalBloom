// Who may do what (0.8.1 spec §4.1, §8): each action is refused without its switch and writes nothing; start and complete
// take the session's person, never one from the request. The writes are stood in for; their own rules are in lib/tasks.

import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  createTask: vi.fn(async () => ({ status: "saved", id: "t1" }) as unknown),
  updateTask: vi.fn(async () => ({ status: "saved" }) as unknown),
  deleteTask: vi.fn(async () => ({ status: "saved" }) as unknown),
  startTask: vi.fn(async () => ({ status: "saved" }) as unknown),
  completeTask: vi.fn(async () => ({ status: "saved" }) as unknown),
}));
vi.mock("@/lib/current-member");
vi.mock("@/lib/tasks/write", () => ({ createTask: fake.createTask, updateTask: fake.updateTask, deleteTask: fake.deleteTask, startTask: fake.startTask }));
vi.mock("@/lib/tasks/complete", () => ({ completeTask: fake.completeTask }));

import type { Switch } from "@/lib/access/switches";
import { guardFor, memberWith } from "@/lib/access/test-guard";
import * as currentMember from "@/lib/current-member";

import { completeTaskAction, createTaskAction, deleteTaskAction, startTaskAction, updateTaskAction } from "./actions";

let who = memberWith("store_a", []);
const as = (...switches: Switch[]) => {
  who = memberWith("store_a", switches);
};
beforeEach(() => {
  vi.clearAllMocks();
  as();
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => who));
});

const id = randomUUID();
const fields = { title: "Reset the front table", note: null, link: null, assigneeId: null, dueDate: null };
const nothingWritten = () => {
  for (const write of Object.values(fake)) expect(write).not.toHaveBeenCalled();
};

describe("create, change and delete", () => {
  it("are refused without tasks.manage and write nothing", async () => {
    as("view");
    expect(await createTaskAction(fields)).toMatchObject({ status: "forbidden" });
    expect(await updateTaskAction({ ...fields, id, expectedVersion: 1 })).toMatchObject({ status: "forbidden" });
    expect(await deleteTaskAction({ id, expectedVersion: 1 })).toMatchObject({ status: "forbidden" });
    nothingWritten();
  });

  it("create passes the session's person and store, never anything the request names", async () => {
    as("view", "tasks.manage");
    const out = await createTaskAction({ ...fields, storeId: "store_b", createdBy: "someone-else", actor: { id: "x", manages: true } });
    expect(out).toEqual({ status: "saved", id: "t1" });
    expect(fake.createTask).toHaveBeenCalledWith("store_a", { id: "member-123", name: "Test User", manages: true }, fields);
  });

  it("answers a bad title in the spec's words and writes nothing", async () => {
    as("view", "tasks.manage");
    expect(await createTaskAction({ ...fields, title: "  " })).toEqual({ status: "refused", message: "Give the task a title." });
    expect(await createTaskAction({ ...fields, title: "x".repeat(121) })).toEqual({ status: "refused", message: "Keep the title under 120 characters." });
    nothingWritten();
  });

  it("update is pinned to the expected version and refuses a malformed one", async () => {
    as("view", "tasks.manage");
    await updateTaskAction({ ...fields, id, expectedVersion: 3 });
    expect(fake.updateTask).toHaveBeenCalledWith("store_a", expect.objectContaining({ manages: true }), id, 3, fields);
    expect(await updateTaskAction({ ...fields, id, expectedVersion: 0 })).toMatchObject({ status: "refused" });
    expect(fake.updateTask).toHaveBeenCalledTimes(1);
  });

  it("delete is pinned to the expected version", async () => {
    as("view", "tasks.manage");
    await deleteTaskAction({ id, expectedVersion: 2 });
    expect(fake.deleteTask).toHaveBeenCalledWith("store_a", expect.objectContaining({ id: "member-123" }), id, 2);
    expect(await deleteTaskAction({ id: "nope", expectedVersion: 2 })).toMatchObject({ status: "refused" });
  });

  it("carries the write's refusal through (assignee not in the store, stale)", async () => {
    as("view", "tasks.manage");
    fake.createTask.mockResolvedValueOnce({ status: "refused", message: "That person isn't in this store." });
    expect(await createTaskAction({ ...fields, assigneeId: "x" })).toEqual({ status: "refused", message: "That person isn't in this store." });
    fake.updateTask.mockResolvedValueOnce({ status: "refused", message: "Someone changed this task. Reload and try again." });
    expect(await updateTaskAction({ ...fields, id, expectedVersion: 1 })).toEqual({ status: "refused", message: "Someone changed this task. Reload and try again." });
  });
});

describe("start and complete", () => {
  it("need only view: a Sales Associate acts, and the write is told whether they manage tasks", async () => {
    as("view");
    await startTaskAction({ id });
    expect(fake.startTask).toHaveBeenCalledWith("store_a", { id: "member-123", name: "Test User", manages: false }, id);
    await completeTaskAction({ id });
    expect(fake.completeTask).toHaveBeenCalledWith("store_a", { id: "member-123", name: "Test User", manages: false }, id, null);
  });

  it("pass on the version the dialog named, for the write to guard by", async () => {
    as("view");
    await completeTaskAction({ id, expectedPublished: 4 });
    expect(fake.completeTask).toHaveBeenCalledWith("store_a", expect.anything(), id, 4);
  });

  it("tell the write a manager manages, so they can complete anyone's", async () => {
    as("view", "tasks.manage");
    await completeTaskAction({ id });
    expect(fake.completeTask).toHaveBeenCalledWith("store_a", expect.objectContaining({ manages: true }), id, null);
  });

  it("are refused for someone without view, and take no person from the request", async () => {
    as();
    expect(await startTaskAction({ id })).toMatchObject({ status: "forbidden" });
    expect(await completeTaskAction({ id })).toMatchObject({ status: "forbidden" });
    nothingWritten();
    as("view");
    await completeTaskAction({ id, userId: "someone-else", manages: true });
    expect(fake.completeTask).toHaveBeenCalledWith("store_a", { id: "member-123", name: "Test User", manages: false }, id, null);
  });

  it("show a second completion as success, and carry a refusal's words", async () => {
    as("view");
    fake.completeTask.mockResolvedValueOnce({ status: "already" });
    expect(await completeTaskAction({ id })).toEqual({ status: "saved" });
    fake.completeTask.mockResolvedValueOnce({ status: "refused", message: "Only the person it's assigned to, or someone who manages tasks, can do that." });
    expect(await completeTaskAction({ id })).toEqual({ status: "refused", message: "Only the person it's assigned to, or someone who manages tasks, can do that." });
  });

  it("refuse a malformed id", async () => {
    as("view");
    expect(await startTaskAction({ id: "nope" })).toMatchObject({ status: "refused" });
    expect(await completeTaskAction(null)).toMatchObject({ status: "refused" });
    nothingWritten();
  });
});
