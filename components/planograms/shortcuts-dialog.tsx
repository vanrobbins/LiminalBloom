// The builder's keyboard shortcuts (0.7.8 spec §4.3): every key in one two-column table. Opened by ? or the corner
// bar's ⋯ on a desktop.

"use client";

import { Dialog } from "@/components/ui/dialog";

const SHORTCUTS: readonly (readonly [string, string])[] = [
  ["Arrows", "Move the selected product"],
  ["Shift + Arrows", "Resize the selected product"],
  ["Alt + Up / Alt + Down", "Move forward / back on a rail"],
  ["Delete or Backspace", "Remove the selected product"],
  ["Enter", "Open the selected product"],
  ["Escape", "Clear the selection, or let go of a product"],
  ["Ctrl + Z", "Undo"],
  ["Ctrl + Shift + Z or Ctrl + Y", "Redo"],
  ["A", "Add a product"],
  ["Ctrl + D", "Duplicate the selected product"],
  ["[ and ]", "Previous and next face"],
  ["?", "Show these shortcuts"],
  ["Ctrl + K or /", "Search the whole app"],
];

type ShortcutsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Keyboard shortcuts" description="On a Mac, Cmd takes the place of Ctrl.">
      <table className="w-full text-left text-sm">
        <thead className="sr-only">
          <tr>
            <th>Keys</th>
            <th>Does</th>
          </tr>
        </thead>
        <tbody>
          {SHORTCUTS.map(([keys, does]) => (
            <tr key={keys} className="border-b border-line-subtle align-top">
              <td className="py-2 pr-4 font-medium whitespace-nowrap text-ink">{keys}</td>
              <td className="py-2 text-ink-muted">{does}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  );
}
