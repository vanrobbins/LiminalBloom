// A tab that hides sends one beacon to the last-seen route, however many hooks watch it.

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => ({ room: null, status: "connecting" }) }));

import { useHiddenSince } from "./use-store-presence";

const beacon = vi.fn();
const setVisibility = (v: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  beacon.mockReset();
  Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: beacon });
  setVisibility("visible");
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useHiddenSince beacon", () => {
  it("sends one beacon when the tab hides, even with two watchers, and none when it shows again", () => {
    renderHook(() => useHiddenSince());
    renderHook(() => useHiddenSince());
    expect(beacon).not.toHaveBeenCalled();
    act(() => setVisibility("hidden"));
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(beacon).toHaveBeenCalledWith("/api/realtime/seen");
    vi.advanceTimersByTime(2000);
    act(() => setVisibility("visible"));
    expect(beacon).toHaveBeenCalledTimes(1);
    act(() => setVisibility("hidden"));
    expect(beacon).toHaveBeenCalledTimes(2);
  });
});
