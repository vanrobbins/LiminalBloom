// Whether the builder's products panel is shown (0.7.8 spec §4.1): remembered per device in localStorage
// (`lb.builder.library`; every access in try/catch, a private window just forgets). With nothing stored it is
// shown from 1280 px up and hidden below, where the grid needs the room; a stored choice wins.

"use client";

import { useSyncExternalStore } from "react";

export const LIBRARY_KEY = "lb.builder.library";
const WIDE_QUERY = "(min-width: 1280px)";

const listeners = new Set<() => void>();
// The choice when storage can't hold it: kept for this page only.
let remembered: boolean | null = null;

function read(): boolean {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(LIBRARY_KEY);
  } catch {
    // Blocked storage: the in-page choice, else the default.
  }
  if (saved === "shown") return true;
  if (saved === "hidden") return false;
  return remembered ?? window.matchMedia(WIDE_QUERY).matches;
}

function write(shown: boolean) {
  remembered = shown;
  try {
    localStorage.setItem(LIBRARY_KEY, shown ? "shown" : "hidden");
  } catch {
    // Not remembered across visits; the page keeps it.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useLibraryShown(): [boolean, (shown: boolean) => void] {
  return [useSyncExternalStore(subscribe, read, () => false), write];
}

/** For tests: forget the in-page choice. */
export function resetLibraryShown() {
  remembered = null;
}
