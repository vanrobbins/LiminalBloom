import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ShortcutsDialog } from "./shortcuts-dialog";

describe("ShortcutsDialog", () => {
  it("lists every builder key with what it does, in a table", () => {
    render(<ShortcutsDialog open onOpenChange={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
    const rows = screen.getAllByRole("row").map((r) => r.textContent);
    for (const keys of ["Ctrl + D", "Ctrl + Shift + Z or Ctrl + Y", "A", "[ and ]", "?", "Ctrl + K or /"]) expect(rows.some((r) => r?.startsWith(keys))).toBe(true);
  });

  it("renders nothing while closed", () => {
    render(<ShortcutsDialog open={false} onOpenChange={() => {}} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
