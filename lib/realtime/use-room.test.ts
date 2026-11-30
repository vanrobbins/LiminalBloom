// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeHub } from "./fake";

const h = vi.hoisted(() => ({ joinRoom: vi.fn() }));
vi.mock("./client", () => ({ joinRoom: h.joinRoom }));

import { useRoom } from "./use-room";

describe("useRoom", () => {
  let hub: ReturnType<typeof createFakeHub>;
  let leaves: ReturnType<typeof vi.fn>[] = [];
  beforeEach(() => {
    vi.clearAllMocks();
    leaves = [];
    hub = createFakeHub();
    h.joinRoom.mockImplementation(() => {
      const room = hub.join({ userId: "me", name: "Me", initials: "M" }, { canWrite: true });
      const leave = vi.fn(room.leave);
      leaves.push(leave);
      return { ...room, leave };
    });
  });

  it("does not join for a null room id", () => {
    const { result } = renderHook(() => useRoom(null));
    expect(h.joinRoom).not.toHaveBeenCalled();
    expect(result.current.room).toBeNull();
  });

  it("joins on mount and leaves on unmount", () => {
    const { result, unmount } = renderHook(() => useRoom("store:a"));
    expect(h.joinRoom).toHaveBeenCalledWith("store:a");
    expect(result.current.room).not.toBeNull();
    expect(result.current.status).toBe("live");
    unmount();
    expect(leaves[0]).toHaveBeenCalledTimes(1);
  });

  it("subscribes to status once per room, not on every render", () => {
    const onStatus = vi.fn();
    h.joinRoom.mockImplementation(() => {
      const room = hub.join({ userId: "me", name: "Me", initials: "M" }, { canWrite: true });
      return { ...room, onStatus: (fn: () => void) => (onStatus(), room.onStatus(fn)) };
    });
    const { rerender } = renderHook(() => useRoom("store:a"));
    const first = onStatus.mock.calls.length;
    rerender();
    rerender();
    expect(onStatus).toHaveBeenCalledTimes(first);
  });

  it("follows status changes", () => {
    const { result } = renderHook(() => useRoom("store:a"));
    act(() => hub.setStatus("paused"));
    expect(result.current.status).toBe("paused");
  });

  it("leaves the old room and joins the new one when the id changes", () => {
    const { rerender } = renderHook(({ id }) => useRoom(id), { initialProps: { id: "store:a" as string | null } });
    rerender({ id: "store:b" });
    expect(h.joinRoom).toHaveBeenLastCalledWith("store:b");
    expect(leaves[0]).toHaveBeenCalledTimes(1);
    rerender({ id: null });
    expect(leaves[1]).toHaveBeenCalledTimes(1);
  });
});
