// The Colours dialog (0.8.2 spec §6.4): the store's categories, each a name and a hue (a slider; a colour is never the
// only signal, the name always shows). Up to 24. Saved through `saveCategories`, each changed row pinned to its version;
// a stale one reloads the colours the store has now and says so.

"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";

import { saveCategories } from "@/app/(app)/schedule/actions";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { hueName } from "@/lib/products/color-family";
import { blockColors } from "@liminal-bloom/scheduler/colors";
import { MAX_CATEGORIES, MAX_CATEGORY_NAME } from "@liminal-bloom/scheduler/limits";
import type { Category } from "@liminal-bloom/scheduler/model";

import { Refusal, SheetFrame } from "./sheet-frame";

type Row = { id: string; name: string; hue: number; version: number | null };
export type CategoriesDialogProps = { categories: readonly Category[]; close: () => void };

const RAMP = `linear-gradient(to right, ${Array.from({ length: 13 }, (_, i) => `oklch(0.7 0.12 ${i * 30})`).join(", ")})`;
const rowsOf = (categories: readonly Category[]): Row[] => categories.map((c) => ({ id: c.id, name: c.name, hue: c.hue, version: c.version }));

export function CategoriesDialog({ categories, close }: CategoriesDialogProps) {
  const router = useRouter();
  const [saved, setSaved] = useState(categories);
  const [rows, setRows] = useState<Row[]>(() => rowsOf(categories));
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const change = (id: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function save() {
    if (rows.some((r) => r.name.trim() === "")) return setLines(["Give every colour a name."]);
    const gone = saved.filter((c) => !rows.some((r) => r.id === c.id));
    const upserts = rows.flatMap((r, position) => {
      const before = saved.find((c) => c.id === r.id);
      if (before && before.name === r.name.trim() && before.hue === r.hue && before.position === position) return [];
      return [{ id: r.id, name: r.name.trim(), hue: r.hue, position, expectedVersion: before?.version ?? null }];
    });
    if (upserts.length === 0 && gone.length === 0) return close();
    setBusy(true);
    setLines([]);
    try {
      const reply = await saveCategories({ upserts, deletes: gone.map((c) => ({ id: c.id, expectedVersion: c.version })) });
      if (reply.ok) {
        router.refresh();
        close();
      } else if (reply.reason === "conflict") {
        setSaved(reply.categories);
        setRows(rowsOf(reply.categories));
        setLines(["Someone else changed the colours. They have been reloaded; make your change again."]);
        router.refresh();
      } else if (reply.reason === "forbidden") setLines(["Your role can't change the schedule."]);
      else setLines([reply.message]);
    } catch {
      setLines(["Couldn't save. Check your connection and try again."]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetFrame title="Colours" description="Names show on every block, so a colour is never the only signal." close={close}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded border border-line-subtle p-3">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="size-6 shrink-0 rounded border-2 bg-(color:--block-bg) border-(color:--block-border) dark:bg-(color:--block-bg-dark) dark:border-(color:--block-border-dark)" style={blockColors(r.hue) as unknown as CSSProperties} />
                <input aria-label="Colour name" className={FIELD_CLASSES} value={r.name} maxLength={MAX_CATEGORY_NAME} onChange={(e) => change(r.id, { name: e.target.value })} />
                <Button icon variant="secondary" aria-label={`Delete ${r.name || "colour"}`} onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))}>
                  <Trash2 aria-hidden="true" strokeWidth={1.75} className="size-4" />
                </Button>
              </div>
              <label className="flex items-center gap-3 text-sm">
                <span className="w-16 shrink-0">Hue ({hueName(r.hue)})</span>
                <input type="range" min={0} max={359} value={r.hue} aria-label={`Hue for ${r.name || "colour"}`} onChange={(e) => change(r.id, { hue: Number(e.target.value) })} className="h-3 w-full cursor-pointer appearance-none rounded" style={{ background: RAMP }} />
              </label>
            </li>
          ))}
        </ul>
        {rows.length >= MAX_CATEGORIES ? <p className="text-sm text-ink-muted">A store keeps up to {MAX_CATEGORIES} colours.</p> : null}
        <Button variant="secondary" disabled={rows.length >= MAX_CATEGORIES} onClick={() => setRows((all) => [...all, { id: crypto.randomUUID(), name: "", hue: (all.length * 47) % 360, version: null }])}>
          <Plus aria-hidden="true" strokeWidth={1.75} className="size-4" /> Add colour
        </Button>
        <Refusal lines={lines} />
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} loadingText="Saving…">
            Done
          </Button>
        </DialogFooter>
      </div>
    </SheetFrame>
  );
}
