// A confirm opened from inside the task sheet is a dialog on top of a dialog: Radix puts focus on the inner dialog itself,
// after the Cancel button's autoFocus ran. Focus goes to Cancel once that has settled, so a stray Enter backs out
// (DECISIONS 12-03). Used for a confirm that stands in a sheet only.

"use client";

import { useEffect, useRef } from "react";

export function useFocusCancel(open: boolean) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => cancel.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [open]);
  return cancel;
}
