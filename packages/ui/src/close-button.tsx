// The one close X: a ghost 44 px icon button, top-right of a title row. Every surface that closes
// (dialog, sheet, panel, toast) uses this, so the icon, the name "Close" and the size never drift;
// no other file imports the lucide X (components/ui/close-icon.test.ts). An action that is not a
// close (cancel, decline, remove) takes its own icon.
//
// `corner` pulls the button into the corner of its row so the icon lines up with the title; callers
// never pass classes (CODESTYLE React 7). Props and ref pass through, so Radix `asChild` closers
// (Dialog.Close, Drawer.Close, Toast.Close) can wrap it.

import { X } from "lucide-react";

import { Button } from "./button";

const CORNER = {
  /** The button sits in a row of its own, or at the end of a search field. */
  none: "",
  /** A row that centres its items: pushed to the right end. */
  end: "-mr-2 ml-auto",
  /** A row that aligns its items to the top (items-start): up and right into the corner. */
  "start-top": "-mr-2 -mt-2",
} as const;

type CloseButtonProps = Omit<React.ComponentProps<typeof Button>, "variant" | "icon" | "className" | "children" | "asChild"> & {
  corner?: keyof typeof CORNER;
};

export function CloseButton({ corner = "none", ...props }: CloseButtonProps) {
  return (
    <Button variant="ghost" icon aria-label="Close" className={CORNER[corner]} {...props}>
      <X aria-hidden="true" strokeWidth={1.75} className="size-5" />
    </Button>
  );
}
