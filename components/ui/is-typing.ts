// Whether a key press came from somewhere that takes typing: a field, an editable element, a dialog or an open menu. Window-level
// shortcuts (Undo, the builder's keys) stand down there.

export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable], [role=dialog], [role=alertdialog], [role=menu]") !== null;
