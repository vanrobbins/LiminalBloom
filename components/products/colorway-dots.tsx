// The colour dots of a style (0.7.4 spec §12.3): one per colorway, the selected one ringed. Past six the rest fold into
// "+N more", which opens the full row. A colorway the store does not carry (Whole catalog) is a hollow dot. Each dot is a
// button named for its colour, with a 44 px hit area around a smaller dot (the touch rule).

"use client";

import { useState } from "react";

import { Tooltip } from "@/components/ui/tooltip";
import { css, tintFor } from "@/lib/products/colors";

export const MAX_DOTS = 6;

export type Dot = { id: string; color: string; swatch: string | null; carried?: boolean };

type ColorwayDotsProps = {
  dots: readonly Dot[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** Names the group for assistive tech: "Colorways of Linen pant". */
  label?: string;
};

export function ColorwayDots({ dots, selectedId, onSelect, label = "Colorways" }: ColorwayDotsProps) {
  const [isOpen, setIsOpen] = useState(false);
  // The selected dot always shows, even if it sits past the sixth.
  const selectedIndex = dots.findIndex((d) => d.id === selectedId);
  const folds = dots.length > MAX_DOTS && !isOpen;
  const shown = folds ? dots.filter((d, i) => i < MAX_DOTS || i === selectedIndex) : dots;
  const hidden = dots.length - shown.length;
  return (
    <div role="group" aria-label={label} data-colorway-dots className="flex flex-wrap items-center">
      {shown.map((d) => {
        const tint = tintFor(d.swatch, d.color);
        const fill = tint ? css(tint) : "var(--line)";
        const hollow = d.carried === false;
        return (
          <Tooltip key={d.id} label={d.color}>
            <button
              type="button"
              aria-label={d.color}
              aria-pressed={d.id === selectedId}
              data-colorway-id={d.id}
              data-hollow={hollow || undefined}
              onClick={() => onSelect(d.id)}
              className="group inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink"
            >
              <span
                aria-hidden="true"
                style={hollow ? { borderColor: fill } : { backgroundColor: fill }}
                className={`size-6 rounded-full border-2 ${hollow ? "bg-transparent" : "border-line-strong"} group-aria-pressed:ring-2 group-aria-pressed:ring-ink group-aria-pressed:ring-offset-2 group-aria-pressed:ring-offset-raised`}
              />
            </button>
          </Tooltip>
        );
      })}
      {hidden > 0 ? (
        <button type="button" onClick={() => setIsOpen(true)} className="inline-flex min-h-11 items-center rounded px-2 text-sm text-ink-muted underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink">
          +{hidden} more
        </button>
      ) : null}
    </div>
  );
}
