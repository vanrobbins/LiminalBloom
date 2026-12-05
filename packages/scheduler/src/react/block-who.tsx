// The block sheet's Colour and Who fields (0.8.2 spec §6.2). Colour: "No colour" first, then the store's colours, the
// chosen one marked with a check as well as a border. Who: Whole team, else a checkbox per person; people who can't
// take the block are disabled and say why in words.

"use client";

import { Check } from "lucide-react";
import type { CSSProperties } from "react";

import { colorsFor } from "@liminal-bloom/scheduler/colors";
import type { Category, Person } from "@liminal-bloom/scheduler/model";

const SWATCH =
  "flex min-h-11 items-center gap-2 rounded border px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const CHIP = "size-4 shrink-0 rounded-full border bg-(color:--block-bg) border-(color:--block-border) dark:bg-(color:--block-bg-dark) dark:border-(color:--block-border-dark)";

export function ColourField({ categories, value, onChange }: { categories: readonly Category[]; value: string | null; onChange: (id: string | null) => void }) {
  const options: { id: string | null; name: string; hue: number | null }[] = [{ id: null, name: "No colour", hue: null }, ...categories.map((c) => ({ id: c.id, name: c.name, hue: c.hue }))];
  return (
    <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button key={o.id ?? "none"} type="button" role="radio" aria-checked={on} className={`${SWATCH} ${on ? "border-ink" : "border-line-strong"}`} onClick={() => onChange(o.id)}>
            {o.hue === null ? <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-dashed border-line-strong" /> : <span aria-hidden="true" className={CHIP} style={colorsFor(o.hue) as CSSProperties} />}
            {o.name}
            {on ? <Check aria-hidden="true" strokeWidth={2} className="size-4" /> : null}
          </button>
        );
      })}
    </div>
  );
}

type WhoFieldProps = {
  people: readonly Person[];
  wholeTeam: boolean;
  selected: ReadonlySet<string>;
  /** Why a person can't take the block, or null. */
  why: (person: Person) => string | null;
  onWholeTeam: (on: boolean) => void;
  onToggle: (id: string) => void;
};

export function WhoField({ people, wholeTeam, selected, why, onWholeTeam, onToggle }: WhoFieldProps) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm text-ink">Who</legend>
      <label className="flex min-h-11 items-center gap-3 text-ink">
        <input type="checkbox" role="switch" className="size-5" checked={wholeTeam} onChange={(e) => onWholeTeam(e.target.checked)} />
        Whole team
      </label>
      {wholeTeam
        ? null
        : people.map((p) => {
            const reason = why(p);
            return (
              <label key={p.id} className="flex min-h-11 items-start gap-3 py-2 text-ink">
                <input type="checkbox" className="mt-0.5 size-5" disabled={reason !== null} checked={reason === null && selected.has(p.id)} onChange={() => onToggle(p.id)} aria-describedby={reason ? `why-${p.id}` : undefined} />
                <span className="flex flex-col">
                  {p.name}
                  {reason ? (
                    <span id={`why-${p.id}`} className="text-sm text-ink-muted">
                      {reason}
                    </span>
                  ) : null}
                </span>
              </label>
            );
          })}
    </fieldset>
  );
}
