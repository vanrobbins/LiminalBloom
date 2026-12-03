// Renders the toast store with Radix Toast: announced to screen readers,
// swipe to dismiss, paused while hovered or focused. Errors are announced
// straight away ("foreground"); confirmations politely ("background").
//
// Toasts float, so they get a shadow (§5.5).

"use client";

import { CircleAlert, CircleCheck, type LucideIcon } from "lucide-react";
import { Toast } from "radix-ui";

import { dismissToast, useToasts, type ToastTone } from "@/lib/toast";
import { Button } from "./button";
import { CloseButton } from "./close-button";

const TONES: Record<ToastTone, { icon: LucideIcon; className: string }> = {
  success: { icon: CircleCheck, className: "text-ok" },
  error: { icon: CircleAlert, className: "text-danger" },
};

export function Toaster() {
  const toasts = useToasts();

  return (
    <Toast.Provider swipeDirection="right" duration={6000}>
      {toasts.map((item) => {
        const { icon: Icon, className } = TONES[item.tone];

        return (
          <Toast.Root
            key={item.id}
            type={item.tone === "error" ? "foreground" : "background"}
            onOpenChange={(open) => {
              if (!open) {
                dismissToast(item.id);
              }
            }}
            className="pointer-events-auto flex items-start gap-3 rounded-lg border border-line-subtle bg-raised p-4 shadow-lg data-[swipe=end]:translate-x-(--radix-toast-swipe-end-x) data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x)"
          >
            <Icon
              aria-hidden="true"
              strokeWidth={1.75}
              className={`mt-0.5 size-5 shrink-0 ${className}`}
            />
            <div className="flex flex-1 flex-col gap-1">
              <Toast.Title className="font-medium text-ink">{item.title}</Toast.Title>
              {item.description ? (
                <Toast.Description className="text-sm text-ink-muted">
                  {item.description}
                </Toast.Description>
              ) : null}
            </div>
            {item.action ? (
              <Toast.Action altText={item.action.label} asChild>
                <Button
                  variant="ghost"
                  icon
                  aria-label={item.action.label}
                  className="-m-2"
                  onClick={() => {
                    item.action?.onSelect();
                    dismissToast(item.id);
                  }}
                >
                  <item.action.icon aria-hidden="true" strokeWidth={1.75} className="size-5" />
                </Button>
              </Toast.Action>
            ) : null}
            <Toast.Close asChild>
              <CloseButton corner="start-top" />
            </Toast.Close>
          </Toast.Root>
        );
      })}
      {/* aria-live="off" is a marker: an open modal sheet aria-hides everything but live regions (and their ancestors), and toasts must stay reachable above it. each toast has pointer-events-auto to undo the sheet's body pointer lock, while the empty viewport stays click-through. */}
      <Toast.Viewport data-toast-viewport="" aria-live="off" className="fixed inset-x-0 bottom-16 z-60 mx-auto flex w-full max-w-sm flex-col gap-2 p-4 outline-none md:right-0 md:bottom-0 md:left-auto md:mx-0" />
    </Toast.Provider>
  );
}
