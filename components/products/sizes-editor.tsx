// The Sizes editor (0.7.4 spec §12.1, §12.3): a colorway's sizes, edited in place. Add, rename, SKU per size, reorder
// and delete each save as they are made (CODESTYLE R3), so it sits inside the product form without joining its Save.
// Quick-add chips come from the product's size range text ("XS–XL"). A refusal says why beside the row.

"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { FIELD_CLASSES } from "@/components/ui/password-field";

// The shared field is full width; a size input takes its own width (w-24 / w-36) so the row fits on one line.
const SIZE_FIELD = FIELD_CLASSES.replace(" w-full", "");
import type { SizeRow } from "@/lib/products/colorways";
import { sizeChips } from "@/lib/products/size-chips";
import type { EditReply } from "@/lib/products/style-reply";

import type { StyleActions } from "./catalog-scope";

type Actions = Pick<StyleActions, "addSizes" | "renameSize" | "setSizeSku" | "reorderSizes" | "deleteSize">;

type SizesEditorProps = {
  productId: string;
  sizes: SizeRow[];
  /** The product's size range text, for the quick-add chips. */
  rangeText?: string;
  actions: Actions;
};

export const MAX_LABEL = 20;

/** What is wrong with a size label before it is sent, or null. */
export function labelProblem(label: string, others: readonly string[]): string | null {
  const text = label.trim();
  if (!text) return "Enter a size.";
  if (text.length > MAX_LABEL) return `Keep the size under ${MAX_LABEL} characters.`;
  if (others.some((o) => o.toLowerCase() === text.toLowerCase())) return "This colorway already has that size.";
  return null;
}

const refusal = (reply: EditReply<object>): string | null =>
  reply.status === "saved" ? null : reply.status === "invalid" ? reply.message : reply.status === "forbidden" ? "Your role can't change sizes." : "Couldn't save. Reload and try again.";

export function SizesEditor({ productId, sizes: initial, rangeText = "", actions }: SizesEditorProps) {
  const [sizes, setSizes] = useState(initial);
  const [label, setLabel] = useState("");
  const [sku, setSku] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [isBusy, setIsBusy] = useState(false);

  const labels = sizes.map((s) => s.label);
  const chips = sizeChips(rangeText).filter((c) => !labels.some((l) => l.toLowerCase() === c.toLowerCase()));

  async function run<T extends object>(work: () => Promise<EditReply<T>>, fail: (message: string) => void = setAddError): Promise<(EditReply<T> & { status: "saved" }) | null> {
    setIsBusy(true);
    try {
      const reply = await work();
      return reply.status === "saved" ? reply : (fail(refusal(reply) ?? ""), null);
    } catch {
      fail("Couldn't save. Check your connection and try again.");
      return null;
    } finally {
      setIsBusy(false);
    }
  }

  async function add(entries: { label: string; sku: string | null }[]) {
    setAddError(null);
    const reply = await run(() => actions.addSizes(productId, entries));
    if (!reply) return;
    const base = sizes.length;
    setSizes((list) => [...list, ...entries.map((e, i) => ({ id: reply.ids[i], label: e.label.trim(), sku: e.sku?.trim() || null, position: base + i }))]);
    setLabel("");
    setSku("");
  }

  function submitNew() {
    const problem = labelProblem(label, labels);
    if (problem) return setAddError(problem);
    void add([{ label: label.trim(), sku: sku.trim() || null }]);
  }

  const fail = (id: string, message: string) => setRowErrors((e) => ({ ...e, [id]: message }));

  async function save(size: SizeRow, field: "label" | "sku", value: string) {
    const text = value.trim();
    if (field === "label" && text === size.label) return;
    if (field === "sku" && text === (size.sku ?? "")) return;
    const problem = field === "label" ? labelProblem(text, labels.filter((l) => l !== size.label)) : null;
    if (problem) return setRowErrors((e) => ({ ...e, [size.id]: problem }));
    setRowErrors(({ [size.id]: _gone, ...rest }) => (void _gone, rest));
    const reply = await run(() => (field === "label" ? actions.renameSize(size.id, text) : actions.setSizeSku(size.id, text || null)), (message) => fail(size.id, message));
    if (reply) setSizes((list) => list.map((s) => (s.id === size.id ? { ...s, [field]: field === "sku" ? text || null : text } : s)));
  }

  async function move(index: number, by: -1 | 1) {
    const next = [...sizes];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    if (await run(() => actions.reorderSizes(productId, next.map((s) => s.id)), (message) => fail(sizes[index].id, message))) setSizes(next);
  }

  async function remove(size: SizeRow) {
    if (await run(() => actions.deleteSize(size.id), (message) => fail(size.id, message))) setSizes((list) => list.filter((s) => s.id !== size.id));
  }

  return (
    <fieldset className="flex flex-col gap-3" aria-busy={isBusy || undefined}>
      <legend className="text-sm font-semibold text-ink">Sizes</legend>
      {sizes.length === 0 ? <p className="text-sm text-ink-muted">No sizes yet. A colorway without sizes works as one product.</p> : null}
      <ul className="flex flex-col gap-2">
        {sizes.map((s, i) => (
          <li key={s.id} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label={`Size ${s.label}`} defaultValue={s.label} onBlur={(e) => void save(s, "label", e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())} className={`${SIZE_FIELD} w-24`} />
              <input aria-label={`SKU for ${s.label}`} placeholder="SKU" defaultValue={s.sku ?? ""} onBlur={(e) => void save(s, "sku", e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())} className={`${SIZE_FIELD} w-36`} />
              <Button type="button" icon variant="ghost" aria-label={`Move ${s.label} up`} disabled={i === 0 || isBusy} onClick={() => void move(i, -1)}>
                <ArrowUp aria-hidden="true" strokeWidth={1.75} className="size-5" />
              </Button>
              <Button type="button" icon variant="ghost" aria-label={`Move ${s.label} down`} disabled={i === sizes.length - 1 || isBusy} onClick={() => void move(i, 1)}>
                <ArrowDown aria-hidden="true" strokeWidth={1.75} className="size-5" />
              </Button>
              <Button type="button" icon variant="ghost" aria-label={`Delete size ${s.label}`} disabled={isBusy} onClick={() => void remove(s)}>
                <Trash2 aria-hidden="true" strokeWidth={1.75} className="size-5" />
              </Button>
            </div>
            {rowErrors[s.id] ? (
              <p role="alert" className="text-sm text-danger">
                {rowErrors[s.id]}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="New size" placeholder="Size" value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), submitNew())} className={`${SIZE_FIELD} w-24`} />
        <input aria-label="New size SKU" placeholder="SKU" value={sku} onChange={(e) => setSku(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), submitNew())} className={`${SIZE_FIELD} w-36`} />
        <Button type="button" icon variant="secondary" aria-label="Add size" disabled={isBusy} onClick={submitNew}>
          <Plus aria-hidden="true" strokeWidth={1.75} className="size-5" />
        </Button>
      </div>
      {addError ? (
        <p role="alert" className="text-sm text-danger">
          {addError}
        </p>
      ) : null}
      {chips.length > 0 ? (
        <div role="group" aria-label={`Quick add from ${rangeText}`} className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <button
              key={c}
              type="button"
              disabled={isBusy}
              onClick={() => void add([{ label: c, sku: null }])}
              className="inline-flex min-h-11 min-w-11 items-center rounded-full border border-line-strong bg-raised px-4 text-sm text-ink focus-visible:outline-2 focus-visible:outline-ink disabled:opacity-60"
            >
              {c}
            </button>
          ))}
          {chips.length > 1 ? (
            <button type="button" disabled={isBusy} onClick={() => void add(chips.map((c) => ({ label: c, sku: null })))} className="inline-flex min-h-11 min-w-11 items-center rounded-full border border-line-strong px-4 text-sm text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink disabled:opacity-60">
              Add all
            </button>
          ) : null}
        </div>
      ) : null}
    </fieldset>
  );
}
