// The selected, movable tile's own keys (grid-tile.tsx): Escape, Alt+Up / Alt+Down (Move forward / back on a shared
// rail), Delete or Backspace (remove) and the arrows (move, Shift to resize). Window-level keys are use-builder-keys.ts.

type TileKeys = {
  onEscape?: () => void;
  onReorder?: (direction: "forward" | "back") => void;
  onRemove?: () => void;
  onKey?: (key: string, shift: boolean) => void;
};

export function tileKeyDown(e: React.KeyboardEvent, { onEscape, onReorder, onRemove, onKey }: TileKeys) {
  if (e.key === "Escape") return onEscape?.();
  if (onReorder && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    return onReorder(e.key === "ArrowUp" ? "forward" : "back");
  }
  if (onRemove && (e.key === "Delete" || e.key === "Backspace")) {
    e.preventDefault();
    return onRemove();
  }
  if (onKey && e.key.startsWith("Arrow")) {
    e.preventDefault();
    onKey(e.key, e.shiftKey);
  }
}
