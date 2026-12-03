import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from "./context-menu";

function Example({ disabled = false, onPick = () => {} }: { disabled?: boolean; onPick?: () => void }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger disabled={disabled}>
        <button type="button">Tile</button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem shortcut="Ctrl+D" onSelect={onPick}>
          Duplicate
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuSub>
          <ContextMenuSubTrigger>Move to face</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuItem>Back</ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** A pointerdown of the given type (jsdom has no PointerEvent to carry it). */
function press(target: Element, pointerType: string) {
  const event = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  fireEvent(target, event);
}

describe("ContextMenu", () => {
  it("opens on a right click with the item and its shortcut", () => {
    render(<Example />);
    fireEvent.contextMenu(screen.getByRole("button", { name: "Tile" }));
    expect(screen.getByRole("menuitem", { name: /Duplicate/ })).toHaveTextContent("Ctrl+D");
    expect(screen.getByRole("menuitem", { name: /Move to face/ })).toBeInTheDocument();
  });

  it("runs an item's handler when it is chosen", () => {
    const onPick = vi.fn();
    render(<Example onPick={onPick} />);
    fireEvent.contextMenu(screen.getByRole("button", { name: "Tile" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Duplicate/ }));
    expect(onPick).toHaveBeenCalledOnce();
  });

  it("ignores the context menu that follows a touch press", () => {
    render(<Example />);
    const tile = screen.getByRole("button", { name: "Tile" });
    press(tile, "touch");
    fireEvent.contextMenu(tile);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens again after a mouse press that follows a touch one", () => {
    render(<Example />);
    const tile = screen.getByRole("button", { name: "Tile" });
    press(tile, "touch");
    press(tile, "mouse");
    fireEvent.contextMenu(tile);
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("leaves the browser's own menu when disabled", () => {
    render(<Example disabled />);
    fireEvent.contextMenu(screen.getByRole("button", { name: "Tile" }));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("keeps items 44 px tall", () => {
    render(<Example />);
    fireEvent.contextMenu(screen.getByRole("button", { name: "Tile" }));
    expect(screen.getByRole("menuitem", { name: /Duplicate/ }).className).toContain("min-h-11");
  });
});
