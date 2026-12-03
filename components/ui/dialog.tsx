// A window over the page for a decision or a short form: first-time outline
// setup and delete confirmations. Radix brings the focus trap, Escape to
// close, and focus back to where it was. A title is required: it is how a
// screen reader names the dialog.

"use client";

import { Dialog as Primitive } from "radix-ui";

import { CloseButton } from "./close-button";

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Room for two planogram grids side by side (Quick Adjust's Compare): max-w-5xl instead of max-w-md. */
  wide?: boolean;
  children: React.ReactNode;
  /** Call `event.preventDefault()` to send focus somewhere other than back to the opener. */
  onCloseAutoFocus?: (event: Event) => void;
};

export function Dialog({ open, onOpenChange, title, description, wide = false, children, onCloseAutoFocus }: DialogProps) {
  return (
    <Primitive.Root open={open} onOpenChange={onOpenChange}>
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <Primitive.Content
          onCloseAutoFocus={onCloseAutoFocus}
          // The dialog itself, not its × (whose tooltip would open and take the first Escape).
          // A field with autoFocus inside still wins: Radix skips this when focus is already in.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.target as HTMLElement).focus();
          }}
          // Without a description, say so, or Radix warns about a missing one.
          {...(description ? {} : { "aria-describedby": undefined })}
          className={`fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[calc(100vw-32px)] ${wide ? "max-w-5xl" : "max-w-md"} -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-line-subtle bg-raised shadow-2xl outline-none`}
        >
          {/* Outside the scroll area, so the title and × stay in reach and nothing ever slides under them. */}
          <div className="flex shrink-0 items-start justify-between gap-4 px-6 pt-6 pb-4">
            <Primitive.Title className="text-xl font-semibold tracking-tight text-balance text-ink">{title}</Primitive.Title>
            <Primitive.Close asChild>
              <CloseButton corner="start-top" />
            </Primitive.Close>
          </div>
          {/* The only part that scrolls. scroll-pb keeps a focused field clear of the pinned footer. */}
          <div
            data-dialog-body
            className="flex min-h-0 flex-1 scroll-pb-24 flex-col gap-4 overflow-y-auto px-6 after:h-2 after:shrink-0"
          >
            {description ? (
              <Primitive.Description className="text-sm text-pretty text-ink-muted">{description}</Primitive.Description>
            ) : null}
            {children}
          </div>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

/**
 * The row of actions at the bottom of a dialog (DECISIONS 12-03): Cancel beside the named action, Cancel first.
 * Give a confirm's Cancel `autoFocus` so a stray Enter backs out instead of destroying; the dialog leaves a
 * field that already has focus alone. Pinned to the bottom edge so a long body scrolls under it.
 */
export function DialogFooter({ children }: { children: React.ReactNode }) {
  return <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap items-center justify-end gap-2 bg-raised px-6 pt-2 pb-4">{children}</div>;
}
