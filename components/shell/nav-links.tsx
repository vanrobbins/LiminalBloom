// The main navigation in the three forms §5.2 asks for: bottom tabs on a
// phone, a labelled icon rail on a tablet, a sidebar on desktop. One list of
// destinations (nav-items.ts); the shell decides which form shows.

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isCurrent, NAV_ITEMS } from "./nav-items";

export type NavVariant = "tabs" | "rail" | "sidebar";

const NAV: Record<NavVariant, string> = {
  // Fixed to the bottom of a phone; the shell pads the page clear of it.
  tabs: "fixed inset-x-0 bottom-0 z-30 border-t border-line-subtle bg-raised md:hidden",
  rail: "w-full",
  sidebar: "w-full",
};

const LIST: Record<NavVariant, string> = {
  tabs: "mx-auto flex max-w-lg",
  rail: "flex flex-col items-center gap-1",
  sidebar: "flex flex-col gap-1",
};

const RING = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink";
const FOCUS = `${RING} motion-safe:transition-transform motion-safe:duration-(--duration-fast) motion-safe:active:scale-[0.97]`;
// A wide surface changes background when pressed instead of scaling: the edges would move several pixels.
const WIDE_FOCUS = `${RING} active:bg-line-subtle`;

const LINK: Record<NavVariant, string> = {
  tabs: `flex min-h-14 flex-1 flex-col items-center justify-center gap-1 border-t-2 text-xs ${FOCUS}`,
  // 72 px in the 80 px rail: "Planograms" at text-xs is about 68 px, so the label stays inside its pill.
  rail: `flex min-h-14 w-18 flex-col items-center justify-center gap-1 rounded text-xs ${FOCUS}`,
  sidebar: `flex min-h-11 items-center gap-3 rounded px-3 text-sm ${WIDE_FOCUS}`,
};

// §5.5: gold marks the current selection. Current and idle never share a
// class, so neither can win by stylesheet order.
const CURRENT: Record<NavVariant, string> = {
  // A filled tab is a shape cue as well as a colour one, like the rail and sidebar.
  tabs: "border-brand bg-brand text-on-brand",
  rail: "bg-brand text-on-brand",
  sidebar: "bg-brand text-on-brand",
};

const IDLE: Record<NavVariant, string> = {
  tabs: "border-transparent text-ink-muted",
  rail: "text-ink-muted",
  sidebar: "text-ink-muted",
};

export function NavLinks({ variant }: { variant: NavVariant }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" data-nav={variant} className={NAV[variant]}>
      <ul className={LIST[variant]}>
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const current = isCurrent(href, pathname);

          return (
            <li key={href} className={variant === "tabs" ? "flex flex-1" : undefined}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={`${LINK[variant]} ${current ? CURRENT[variant] : IDLE[variant]}`}
              >
                <Icon aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
