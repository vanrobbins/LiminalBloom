import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIBRARY_KEY, resetLibraryShown, useLibraryShown } from "./use-library-shown";

const wide = (matches: boolean) => vi.spyOn(window, "matchMedia").mockReturnValue({ matches, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList);

describe("useLibraryShown", () => {
  beforeEach(() => {
    localStorage.clear();
    resetLibraryShown();
  });
  afterEach(() => vi.restoreAllMocks());

  it("starts shown from 1280 px and hidden below", () => {
    wide(true);
    expect(renderHook(() => useLibraryShown()).result.current[0]).toBe(true);
    wide(false);
    expect(renderHook(() => useLibraryShown()).result.current[0]).toBe(false);
  });

  it("a stored choice wins over the width", () => {
    wide(false);
    localStorage.setItem(LIBRARY_KEY, "shown");
    expect(renderHook(() => useLibraryShown()).result.current[0]).toBe(true);
    wide(true);
    localStorage.setItem(LIBRARY_KEY, "hidden");
    expect(renderHook(() => useLibraryShown()).result.current[0]).toBe(false);
  });

  it("remembers a change in localStorage", () => {
    wide(true);
    const { result } = renderHook(() => useLibraryShown());
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(localStorage.getItem(LIBRARY_KEY)).toBe("hidden");
  });

  it("works when storage throws, keeping the choice for the page", () => {
    wide(true);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useLibraryShown());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
  });
});
