// A right-click menu (0.7.8 spec §4.2): the builder's tile and empty-cell menus on a desktop. Radix brings the
// keyboard handling and the ARIA roles; this file styles it like dropdown-menu.tsx. Mouse and pen only: a touch
// press (Radix would open on a long press) is ignored, so it never fights the 500 ms name tooltip or a drag hold.
//
// Several small exports in one file, like dropdown-menu.tsx: the parts of one menu, never used apart.

"use client";

import { ChevronRight } from "lucide-react";
import { ContextMenu as Menu } from "radix-ui";
import { useRef } from "react";

const ITEM =
  "flex min-h-11 w-full cursor-default select-none items-center gap-3 rounded px-3 text-left text-sm text-ink outline-none data-[disabled]:opacity-60 data-[highlighted]:bg-line-subtle active:bg-line-subtle";
const PANEL = "z-50 flex w-60 max-w-[calc(100vw-16px)] flex-col overflow-y-auto rounded-lg border border-line bg-raised p-1 shadow-lg";

export const ContextMenu = Menu.Root;
export const ContextMenuSub = Menu.Sub;

/** Wraps one element (`asChild`); `disabled` leaves the browser's own menu. `onKeyDown` joins the element's own. */
export function ContextMenuTrigger({ disabled = false, onKeyDown, children }: { disabled?: boolean; onKeyDown?: React.KeyboardEventHandler; children: React.ReactElement }) {
  // The pointer type of the press that is in play: a touch one never opens the menu.
  const touch = useRef(false);
  return (
    <Menu.Trigger
      asChild
      disabled={disabled}
      onPointerDownCapture={(e) => {
        touch.current = e.pointerType === "touch";
      }}
      // A key opening it (a synthetic contextmenu from the caller) is not a touch, whatever pressed last.
      onKeyDownCapture={() => {
        touch.current = false;
      }}
      onKeyDown={onKeyDown}
      // Radix skips its own handler when ours prevents the default: no menu (the page's own menu is blocked too, as it is on touch).
      onPointerDown={(e) => {
        if (e.pointerType === "touch") e.preventDefault();
      }}
      onContextMenu={(e) => {
        if (touch.current) e.preventDefault();
      }}
    >
      {children}
    </Menu.Trigger>
  );
}

/** `onCloseAutoFocus`: `event.preventDefault()` to send focus somewhere other than back to the element. */
export function ContextMenuContent({ children, onCloseAutoFocus }: { children: React.ReactNode; onCloseAutoFocus?: (event: Event) => void }) {
  return (
    <Menu.Portal>
      <Menu.Content collisionPadding={8} className={PANEL} onCloseAutoFocus={onCloseAutoFocus}>
        {children}
      </Menu.Content>
    </Menu.Portal>
  );
}

/** `shortcut`: the key, on the right in `text-ink-muted`. */
export function ContextMenuItem({ className = "", children, shortcut, ...props }: React.ComponentProps<typeof Menu.Item> & { shortcut?: string }) {
  return (
    <Menu.Item className={`${ITEM} ${className}`.trim()} {...props}>
      <span className="min-w-0 flex-1">{children}</span>
      {shortcut ? <span className="shrink-0 text-xs text-ink-muted">{shortcut}</span> : null}
    </Menu.Item>
  );
}

export function ContextMenuSubTrigger({ className = "", children, ...props }: React.ComponentProps<typeof Menu.SubTrigger>) {
  return (
    <Menu.SubTrigger className={`${ITEM} data-[state=open]:bg-line-subtle ${className}`.trim()} {...props}>
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronRight aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
    </Menu.SubTrigger>
  );
}

export function ContextMenuSubContent({ children }: { children: React.ReactNode }) {
  return (
    <Menu.Portal>
      <Menu.SubContent sideOffset={6} collisionPadding={8} className={PANEL}>
        {children}
      </Menu.SubContent>
    </Menu.Portal>
  );
}

export function ContextMenuSeparator() {
  return <Menu.Separator className="my-1 h-px shrink-0 bg-line-subtle" />;
}
