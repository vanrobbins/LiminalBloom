// The one button. Five variants, all at least 44 px tall (§5.4). Gold is
// the primary action only (§5.5).
//
// `asChild` hands the styling to its child through Radix Slot, so a link can
// look like a button and still be a real link: it opens in a new tab, shows
// its address, and is announced as a link.

import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import { isValidElement } from "react";

import { Tooltip } from "./tooltip";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "quiet-danger";

const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink motion-safe:transition-transform motion-safe:duration-(--duration-fast) motion-safe:active:scale-[0.97]";

// Dimming a disabled button; the filled danger button skips it, because dimmed rose under its light label falls below
// 4.5:1, and shows a tint with danger text instead (A11 audit).
const DIMMED = "disabled:opacity-60";

// Classes are added, never merged, so a caller cannot undo px-4 with px-0;
// the shape is chosen here instead.
const LABELLED = "px-4";
const ICON_ONLY = "size-11 shrink-0";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-brand font-medium text-on-brand",
  secondary: "border border-line-strong bg-raised text-ink",
  // Ink, not gold: gold underline read as decoration (UX audit U2).
  ghost: "text-ink underline underline-offset-4",
  danger: "bg-danger-fill font-medium text-on-danger disabled:bg-danger-tint disabled:text-danger disabled:border disabled:border-line",
  // A destructive action that isn't the page's main one, e.g. Delete beside Edit.
  "quiet-danger": "border border-line-strong bg-raised text-danger",
};

type ButtonProps = React.ComponentProps<"button"> & {
  variant?: ButtonVariant;
  loading?: boolean;
  /** Replaces the label while loading, naming the work: "Signing in…". */
  loadingText?: string;
  asChild?: boolean;
  /** A 44 px square holding only an icon. Give it an accessible name. */
  icon?: boolean;
};

export function Button({
  variant = "primary",
  loading = false,
  loadingText,
  asChild = false,
  icon = false,
  className = "",
  disabled,
  type,
  children,
  ...props
}: ButtonProps) {
  const shape = icon ? ICON_ONLY : LABELLED;
  const dim = variant === "danger" ? "" : DIMMED;
  const classes = `${BASE} ${shape} ${dim} ${VARIANT_CLASSES[variant]} ${className}`.replace(/ +/g, " ").trim();
  // An icon-only button shows its name as a tooltip (Week 6.5 spec §5.1), read
  // from the same aria-label, so the two can't drift. With asChild the label
  // may sit on the child (a link).
  const childLabel = isValidElement<{ "aria-label"?: string }>(children) ? children.props["aria-label"] : undefined;
  const name = icon ? (props["aria-label"] ?? childLabel) : undefined;
  if (icon && !name && process.env.NODE_ENV === "development") {
    throw new Error("An icon-only Button needs an aria-label: it names the button and its tooltip.");
  }
  const named = (element: React.ReactElement) => (name ? <Tooltip label={name}>{element}</Tooltip> : element);

  if (asChild) {
    return named(
      <Slot.Root className={classes} {...props}>
        {children}
      </Slot.Root>,
    );
  }

  return named(
    <button
      type={type ?? "button"}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes}
      {...props}
    >
      {loading ? (
        <>
          <LoaderCircle
            aria-hidden="true"
            strokeWidth={1.75}
            className="size-4 animate-spin motion-reduce:animate-none"
          />
          {loadingText ?? children}
        </>
      ) : (
        children
      )}
    </button>,
  );
}
