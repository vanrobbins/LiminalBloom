import { render as renderIn, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
const save = vi.hoisted(() => vi.fn());
const actions = vi.hoisted(() => ({ saveDay: vi.fn(), createDay: vi.fn(), deleteDay: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@liminal-bloom/ui/use-media-query", () => ({ PHONE_QUERY: "phone", useMediaQuery: () => false }));

import type { Day } from "../model";
import type { Result } from "../ops";

import { CategoriesDialog } from "./categories-dialog";
import { DayHeader } from "./day-header";
import { PersonSheet } from "./person-sheet";
import { category, day, withHost } from "./test-schedule";
import { deleteEffects, TimeSheet } from "./time-sheet";

const render = (ui: React.ReactElement) => renderIn(ui, { wrapper: withHost({ ...actions, saveCategories: save }) });

beforeEach(() => vi.clearAllMocks());

const editorFor = (d: Day) => ({ edit: vi.fn((op: (x: Day) => Result) => op(d)) });
const withMember = (): Day => ({ ...day(), people: [{ ...day().people[0], userId: "u-sam" }] });

describe("PersonSheet", () => {
  it("disables members already on the day and adds the chosen one in one op", async () => {
    const d = withMember();
    const editor = editorFor(d);
    const close = vi.fn();
    render(<PersonSheet editor={editor} day={d} close={close} personId={null} members={[{ userId: "u-sam", name: "Sam" }, { userId: "u-ana", name: "Ana" }]} />);
    expect(screen.getByRole("option", { name: /Sam/ })).toBeDisabled();
    await userEvent.selectOptions(screen.getByRole("combobox"), "u-ana");
    expect(screen.getByLabelText("Name")).toHaveValue("Ana");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(editor.edit).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalled();
  });

  it("adds a name only, and shows a refusal without closing", async () => {
    const d = day();
    const editor = { edit: vi.fn(() => ({ ok: false as const, issues: ["No room."] })) };
    const close = vi.fn();
    render(<PersonSheet editor={editor} day={d} close={close} personId={null} members={[]} />);
    await userEvent.type(screen.getByLabelText("Name"), "Pat");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByRole("alert")).toHaveTextContent("No room.");
    expect(close).not.toHaveBeenCalled();
  });

  it("deletes a person with one op", async () => {
    const d = day();
    const editor = editorFor(d);
    render(<PersonSheet editor={editor} day={d} close={vi.fn()} personId={d.people[0].id} members={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete person" }));
    expect(editor.edit).toHaveBeenCalledTimes(1);
  });
});

describe("PersonSheet for a member", () => {
  it("keeps the name read-only, since the server keeps the member's own", () => {
    const d = withMember();
    render(<PersonSheet editor={editorFor(d)} day={d} close={vi.fn()} personId={d.people[0].id} members={[]} />);
    expect(screen.getByLabelText(/^Name/)).toHaveAttribute("readonly");
  });
});

describe("TimeSheet", () => {
  const two = (): Day => ({ ...day(), slots: [{ id: "s1", startsAt: 420, endsAt: 450 }, { id: "s2", startsAt: 450, endsAt: 480 }], blocks: [{ ...day().blocks[0], startSlotId: "s1", span: 1, label: "Greet" }] });

  it("names the blocks a delete changes before it deletes", async () => {
    const d = two();
    expect(deleteEffects(d, "s1")).toEqual(['"Greet" moves to 7:30–8:00 AM.']);
    const editor = editorFor(d);
    render(<TimeSheet editor={editor} day={d} close={vi.fn()} slotId="s1" />);
    await userEvent.click(screen.getByRole("button", { name: "Delete time" }));
    expect(screen.getByText(/"Greet" moves to 7:30–8:00 AM/)).toBeInTheDocument();
    expect(editor.edit).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete time" }));
    expect(editor.edit).toHaveBeenCalledTimes(1);
  });

  it("refuses an end before the start", async () => {
    const d = two();
    const editor = editorFor(d);
    render(<TimeSheet editor={editor} day={d} close={vi.fn()} slotId={null} />);
    const ends = screen.getByLabelText("Ends");
    await userEvent.clear(ends);
    await userEvent.type(ends, "06:00");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByRole("alert")).toHaveTextContent("end after it starts");
    expect(editor.edit).not.toHaveBeenCalled();
  });
});

describe("CategoriesDialog", () => {
  it("reloads the colours and says so when a version is stale", async () => {
    save.mockResolvedValue({ ok: false, reason: "conflict", categories: [{ ...category, name: "Theirs", version: 2 }] });
    render(<CategoriesDialog categories={[category]} close={vi.fn()} />);
    const name = screen.getByLabelText("Colour name");
    await userEvent.clear(name);
    await userEvent.type(name, "Mine");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ upserts: [expect.objectContaining({ name: "Mine", expectedVersion: 1 })] }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Someone else changed the colours");
    expect(screen.getByLabelText("Colour name")).toHaveValue("Theirs");
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe("Colours swatch", () => {
  it("follows the theme through the colour variables", () => {
    render(<CategoriesDialog categories={[category]} close={vi.fn()} />);
    const swatch = document.querySelector("span.size-6") as HTMLElement;
    expect(swatch.className).toContain("dark:bg-(color:--block-bg-dark)");
    expect(swatch.style.getPropertyValue("--block-bg-dark")).not.toBe("");
  });
});

describe("DayHeader", () => {
  it("sets priorities once on blur and wires Undo and Redo", async () => {
    const editor = { day: day(), setPriorities: vi.fn(), undo: vi.fn(), redo: vi.fn(), canUndo: true, canRedo: false };
    render(<DayHeader editor={editor} canEdit />);
    await userEvent.type(screen.getByLabelText("Priorities"), "Floor set");
    await userEvent.tab();
    expect(editor.setPriorities).toHaveBeenCalledTimes(1);
    expect(editor.setPriorities).toHaveBeenCalledWith("Floor set");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(editor.undo).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
  });
});
