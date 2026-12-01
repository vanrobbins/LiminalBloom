// The product form's Style picker (0.7.4 spec §12.3): none, an existing style, or a new one made from this product.
// Choosing only sets the choice; the form applies it after the product itself saves (`applyStyleChoice`), so one Save
// does it all. Only styles of the product's category are offered (colorways of a style share one).

"use client";

import { Label } from "radix-ui";
import { useId } from "react";

import { FIELD_CLASSES } from "@/components/ui/password-field";
import type { StyleOption } from "@/lib/products/style-options";

import type { StyleActions } from "./catalog-scope";

export type StyleChoice = { kind: "none" } | { kind: "new" } | { kind: "existing"; styleId: string };

const NEW = "new";
const NONE = "none";

type StylePickerProps = {
  styles: readonly StyleOption[];
  /** Where the product is now (null for none, and for a product not yet saved). */
  currentId: string | null;
  categoryId: string;
  value: StyleChoice;
  onChange: (choice: StyleChoice) => void;
  error?: string;
};

export const choiceOf = (currentId: string | null): StyleChoice => (currentId ? { kind: "existing", styleId: currentId } : { kind: "none" });

export function StylePicker({ styles, currentId, categoryId, value, onChange, error }: StylePickerProps) {
  const id = useId();
  const offered = styles.filter((s) => s.id === currentId || s.categoryId === null || categoryId === "" || s.categoryId === categoryId);
  const selected = value.kind === "existing" ? value.styleId : value.kind === "new" ? NEW : NONE;
  return (
    <div className="flex flex-col gap-1">
      <Label.Root htmlFor={id} className="text-sm text-ink">
        Style
      </Label.Root>
      <select
        id={id}
        value={selected}
        onChange={(e) => onChange(e.target.value === NONE ? { kind: "none" } : e.target.value === NEW ? { kind: "new" } : { kind: "existing", styleId: e.target.value })}
        aria-describedby={`${id}-hint`}
        aria-invalid={error ? true : undefined}
        className={FIELD_CLASSES}
      >
        <option value={NONE}>No style</option>
        {offered.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
            {s.styleNumber ? ` · ${s.styleNumber}` : ""} ({s.colorways} {s.colorways === 1 ? "colorway" : "colorways"})
          </option>
        ))}
        {currentId === null ? <option value={NEW}>New style from this product</option> : null}
      </select>
      <p id={`${id}-hint`} className="text-sm text-ink-muted">
        A style groups colorways of one product, so Search shows them as one card.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type Writes = Pick<StyleActions, "createStyle" | "addToStyle" | "removeFromStyle">;

/** Makes the saved product's style what the picker says; the words of why not, or null when it is done (or nothing changed). */
export async function applyStyleChoice(actions: Writes, productId: string, currentId: string | null, choice: StyleChoice): Promise<string | null> {
  const wanted = choice.kind === "existing" ? choice.styleId : null;
  if (choice.kind === "new") {
    if (currentId !== null) return null;
    const reply = await actions.createStyle(productId);
    return reply.status === "saved" ? null : replyText(reply);
  }
  if (wanted === currentId) return null;
  if (currentId !== null) {
    const removed = await actions.removeFromStyle(productId);
    if (removed.status !== "saved") return replyText(removed);
  }
  if (wanted === null) return null;
  const added = await actions.addToStyle(productId, wanted);
  return added.status === "saved" ? null : replyText(added);
}

function replyText(reply: { status: string; message?: string }): string {
  return reply.status === "invalid" && reply.message ? reply.message : reply.status === "forbidden" ? "Your role can't change styles." : "Couldn't change the style. Reload and try again.";
}
