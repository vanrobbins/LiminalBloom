import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POLL_MS, REFRESH_GAP_MS, useRefreshOnReturn } from "./use-refresh-on-return";

let visibility: DocumentVisibilityState = "visible";

const show = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
});

afterEach(() => {
  delete (document as { visibilityState?: unknown }).visibilityState;
  vi.useRealTimers();
});

describe("useRefreshOnReturn", () => {
  it("does not refresh on mount", () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshOnReturn({ active: false, refresh }));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes once when the tab becomes visible again", () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshOnReturn({ active: false, refresh }));
    act(() => show("hidden"));
    expect(refresh).not.toHaveBeenCalled();
    act(() => show("visible"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes when the window is focused", () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshOnReturn({ active: false, refresh }));
    act(() => window.dispatchEvent(new Event("focus")));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a visibility change and a focus together, or two returns within the gap, refresh once", () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshOnReturn({ active: false, refresh }));
    act(() => {
      show("visible");
      window.dispatchEvent(new Event("focus"));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(REFRESH_GAP_MS - 1));
    act(() => show("visible"));
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(1));
    act(() => show("visible"));
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("polls every POLL_MS only while active", () => {
    const refresh = vi.fn();
    const { rerender } = renderHook(({ active }) => useRefreshOnReturn({ active, refresh }), { initialProps: { active: false } });
    act(() => vi.advanceTimersByTime(POLL_MS * 2));
    expect(refresh).not.toHaveBeenCalled();
    rerender({ active: true });
    act(() => vi.advanceTimersByTime(POLL_MS));
    expect(refresh).toHaveBeenCalledTimes(1);
    rerender({ active: false });
    act(() => vi.advanceTimersByTime(POLL_MS * 2));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not poll while the tab is hidden, and the return refreshes once", () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshOnReturn({ active: true, refresh }));
    act(() => show("hidden"));
    act(() => vi.advanceTimersByTime(POLL_MS * 3));
    expect(refresh).not.toHaveBeenCalled();
    act(() => show("visible"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a new refresh function each render does not restart the poll or the listeners", () => {
    const refresh = vi.fn();
    const { rerender } = renderHook(({ fn }) => useRefreshOnReturn({ active: true, refresh: fn }), { initialProps: { fn: refresh } });
    act(() => vi.advanceTimersByTime(POLL_MS - 1000));
    rerender({ fn: vi.fn(() => refresh()) });
    act(() => vi.advanceTimersByTime(1000));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("stops listening on unmount", () => {
    const refresh = vi.fn();
    const { unmount } = renderHook(() => useRefreshOnReturn({ active: true, refresh }));
    unmount();
    act(() => {
      show("visible");
      vi.advanceTimersByTime(POLL_MS * 2);
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});
