import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addSlot, deleteBlock, addBlock } from "../ops";
import { sampleDay } from "../testing";
import { useDayEditor, type SaveDay } from "./use-day-editor";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const ok: SaveDay = vi.fn(async () => ({ ok: true as const, version: 2 }));
const add = (day: ReturnType<typeof sampleDay>) => addBlock(day, { id: "x", startSlotId: "t1", label: "New", personIds: ["a"] });

describe("useDayEditor", () => {
  it("applies an op, saves 600 ms later, and says Saved", async () => {
    const save = vi.fn(ok);
    const { result } = renderHook(() => useDayEditor(sampleDay(), { save }));
    act(() => void result.current.edit(add));
    expect(result.current.day.blocks).toHaveLength(1);
    expect(result.current.status).toBe("saving");
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][1]).toBe(1);
    expect(save.mock.calls[0][0].blocks.upserts).toHaveLength(1);
    expect(result.current.status).toBe("saved");
    expect(result.current.day.version).toBe(2);
  });

  it("refuses an op that breaks a rule and leaves the day alone", () => {
    const { result } = renderHook(() => useDayEditor(sampleDay({ blocks: [{ id: "y", startSlotId: "t1", span: 1, label: "Y", note: null, categoryId: null, wholeTeam: false, personIds: ["a"] }] }), { save: ok }));
    let r;
    act(() => {
      r = result.current.edit((d) => addBlock(d, { id: "x", startSlotId: "t1", label: "Z", personIds: ["a"] }));
    });
    expect(r).toMatchObject({ ok: false });
    expect(result.current.day.blocks).toHaveLength(1);
    expect(result.current.canUndo).toBe(false);
  });

  it("undoes and redoes", () => {
    const { result } = renderHook(() => useDayEditor(sampleDay(), { save: ok }));
    act(() => void result.current.edit(add));
    act(() => void result.current.undo());
    expect(result.current.day.blocks).toHaveLength(0);
    expect(result.current.canRedo).toBe(true);
    act(() => void result.current.redo());
    expect(result.current.day.blocks).toHaveLength(1);
  });

  it("retries a limited save (not final) and says why, then clears the words on the next save", async () => {
    const save = vi.fn<SaveDay>().mockResolvedValueOnce({ ok: false, reason: "limited" }).mockResolvedValue({ ok: true, version: 2 });
    const onRefused = vi.fn();
    const { result } = renderHook(() => useDayEditor(sampleDay(), { save, onRefused }));
    act(() => void result.current.edit(add));
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(result.current.status).toBe("retrying");
    expect(result.current.notice).toBe("Too many saves. Wait a minute.");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(save).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("saved");
    expect(result.current.notice).toBeNull();
    expect(onRefused).not.toHaveBeenCalled();
  });

  it("retries after a failure and shows the words", async () => {
    const save = vi.fn<SaveDay>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ok: true, version: 2 });
    const { result } = renderHook(() => useDayEditor(sampleDay(), { save }));
    act(() => void result.current.edit(add));
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(result.current.status).toBe("retrying");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(save).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("saved");
  });

  it("takes the server's day on a conflict and counts what was dropped", async () => {
    const server = sampleDay({ version: 5, priorities: "Theirs" });
    const save: SaveDay = async () => ({ ok: false, reason: "conflict", day: server });
    const { result } = renderHook(() => useDayEditor(sampleDay(), { save }));
    act(() => void result.current.edit(add));
    act(() => void result.current.edit((d) => addSlot(d, { id: "t9", startsAt: 600, endsAt: 630 })));
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(result.current.day).toBe(server);
    expect(result.current.notice).toBe("Someone else changed this day. It has been reloaded; your last 2 changes weren't saved.");
    expect(result.current.canUndo).toBe(false);
    expect(result.current.status).toBe("saved");
  });

  it("flushes on unmount and on pagehide", async () => {
    const save = vi.fn(ok);
    const { result, unmount } = renderHook(() => useDayEditor(sampleDay(), { save }));
    act(() => void result.current.edit(add));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(save).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(0));
    const second = renderHook(() => useDayEditor(sampleDay(), { save }));
    act(() => void second.result.current.edit(add));
    second.unmount();
    expect(save).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("batches edits made during a save into the next one", async () => {
    let release!: () => void;
    const save = vi.fn<SaveDay>().mockImplementationOnce(() => new Promise((res) => { release = () => res({ ok: true, version: 2 }); }));
    save.mockResolvedValue({ ok: true, version: 3 });
    const { result } = renderHook(() => useDayEditor(sampleDay(), { save }));
    act(() => void result.current.edit(add));
    await act(() => vi.advanceTimersByTimeAsync(600));
    act(() => void result.current.edit((d) => deleteBlock(d, "x")));
    act(() => void result.current.setPriorities("Go"));
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => release());
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][1]).toBe(2);
    expect(save.mock.calls[1][0].priorities).toBe("Go");
  });

  it("treats an invalid or refused save as final: reloads the saved day, says why and how much was dropped, never retries", async () => {
    const save = vi.fn<SaveDay>().mockResolvedValue({ ok: false, reason: "invalid", issues: ["Sam is already in a block at 7:00 AM."] });
    const onRefused = vi.fn();
    const first = sampleDay();
    const { result } = renderHook(() => useDayEditor(first, { save, onRefused }));
    act(() => void result.current.edit(add));
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(result.current.day).toBe(first);
    expect(result.current.notice).toBe("Sam is already in a block at 7:00 AM. The day has been reloaded; your last change wasn't saved.");
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("saved");
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(save).toHaveBeenCalledTimes(1);
    act(() => void result.current.edit(add));
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("stops saving for good when the day is gone, also on unmount", async () => {
    const save = vi.fn<SaveDay>().mockResolvedValue({ ok: false, reason: "gone" });
    const { result, unmount } = renderHook(() => useDayEditor(sampleDay(), { save }));
    act(() => void result.current.edit(add));
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(result.current.notice).toContain("This day was deleted");
    act(() => void result.current.edit((d) => addSlot(d, { id: "t9", startsAt: 600, endsAt: 630 })));
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    unmount();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("drops a deleted colour from blocks without making a change to save", async () => {
    const save = vi.fn(ok);
    const day = sampleDay({ blocks: [{ id: "y", startSlotId: "t1", span: 1, label: "Y", note: null, categoryId: "c1", wholeTeam: false, personIds: ["a"] }] });
    const { result } = renderHook(() => useDayEditor(day, { save }));
    act(() => result.current.dropCategories(new Set(["c2"])));
    expect(result.current.day.blocks[0].categoryId).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(save).not.toHaveBeenCalled();
  });
});
