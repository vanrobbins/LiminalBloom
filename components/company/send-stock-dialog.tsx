// Send stock (0.7.4 spec §4.2, §5.5, §12.4): where, then how many (the same for every store, or by volume group; one number
// per size when the colorway has sizes), the reach shown before anything is sent, one confirm. A fresh request id per
// opening makes a double tap send once. The result line is handed back to the product sheet.

"use client";

import { useEffect, useState } from "react";

import { sendPreviewAction, sendStockAction } from "@/app/(app)/company/catalog/stock-actions";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { reachText, scopeOf, sentText, skippedOf, type ReachGroup } from "@/lib/stock/reach-text";
import type { SendAmounts } from "@/lib/stock/send-input";

import { ActionDialog } from "./action-dialog";
import { SendTargetSelect, firstTarget, targetOf, type SendOptions } from "./send-target-select";

type Preview = { targetKind: string; targetName: string; sizes: { id: string; label: string }[]; groups: ReachGroup[] };
type Mode = "same" | "volume";

const MAX = 9999;
const WHOLE = `Use whole numbers up to ${MAX.toLocaleString("en-US")}.`;
/** A typed number: blank is 0; null is not a whole number 0-9999. */
const num = (text: string | undefined): number | null => (!text || text.trim() === "" ? 0 : /^\d{1,4}$/.test(text.trim()) ? Number(text) : null);
const REFUSED: Record<string, string> = { "not-found": "That product no longer exists.", "invalid-target": "That place no longer exists.", forbidden: "Your role can't send stock." };

type Props = { productId: string; productName: string; options: SendOptions; opener: HTMLElement | null; onClose: () => void; onSent: (text: string) => void };

export function SendStockDialog({ productId, productName, options, opener, onClose, onSent }: Props) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [value, setValue] = useState(firstTarget(options));
  const [preview, setPreview] = useState<Preview | { error: string } | null>(null);
  const [mode, setMode] = useState<Mode>("same");
  const [counts, setCounts] = useState<Record<string, string>>({});

  useEffect(() => {
    let current = true;
    sendPreviewAction(productId, targetOf(value))
      .then((reply) => {
        if (!current) return;
        if (reply.status === "ok") setPreview({ targetKind: reply.targetKind, targetName: reply.targetName, sizes: reply.sizes, groups: reply.groups });
        else setPreview({ error: reply.status === "refused" ? reply.message : (REFUSED[reply.status] ?? "Couldn't check that place.") });
      })
      .catch(() => current && setPreview({ error: "Couldn't check that place. Check your connection and try again." }));
    return () => {
      current = false;
    };
  }, [productId, value]);

  const ok = preview && !("error" in preview) ? preview : null;
  const sizes = ok?.sizes ?? [];
  const sized = sizes.length > 0;
  const stores = ok ? ok.groups.reduce((n, g) => n + g.carry + skippedOf(g), 0) : 0;
  const byVolume = mode === "volume" && stores > 1;
  const rows = byVolume && ok ? ok.groups : [{ key: "all", name: "Every store" }];
  const slots = sized ? sizes.map((s) => s.id) : [null];
  const cell = (key: string, sizeId: string | null) => counts[sizeId ? `${key}:${sizeId}` : key];
  // The number per store for a row, summed over sizes; null when a field isn't a whole number.
  const perStore = (key: string): number | null => slots.reduce<number | null>((sum, id) => (sum === null || num(cell(key, id)) === null ? null : sum + (num(cell(key, id)) ?? 0)), 0);
  const valid = ok !== null && rows.every((r) => perStore(r.key) !== null);
  const reach = Object.fromEntries((ok?.groups ?? []).map((g) => [g.key, perStore(byVolume ? g.key : "all") ?? 0]));
  const scope = ok ? scopeOf(ok.targetKind, ok.targetName) : null;
  const carries = ok !== null && ok.groups.some((g) => g.carry > 0 && (reach[g.key] ?? 0) > 0);

  function amounts(): SendAmounts {
    const bySize = (key: string) => Object.fromEntries(sizes.map((s) => [s.id, num(cell(key, s.id)) ?? 0]));
    if (!byVolume) return sized ? { mode: "same", sizes: bySize("all") } : { mode: "same", each: perStore("all") ?? 0 };
    return sized
      ? { mode: "volume", groupSizes: Object.fromEntries(rows.map((r) => [r.key, bySize(r.key)])) }
      : { mode: "volume", groups: Object.fromEntries(rows.map((r) => [r.key, perStore(r.key) ?? 0])) };
  }

  async function run(): Promise<string | null> {
    const out = await sendStockAction({ productId, target: targetOf(value), amounts: amounts(), requestId });
    if (out.status === "sent") {
      onSent(sentText(out, !byVolume && !sized ? perStore("all") : null, scope));
      return null;
    }
    if (out.status === "none-carry") return `No store${scope ? ` in ${scope}` : ""} carries it. Assign it to them first.`;
    return out.status === "invalid" || out.status === "refused" ? out.message : (REFUSED[out.status] ?? "Couldn't send that.");
  }

  const field = (key: string, sizeId: string | null, label: string) => (
    <input
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      aria-invalid={num(cell(key, sizeId)) === null}
      value={cell(key, sizeId) ?? ""}
      maxLength={4}
      onChange={(event) => setCounts((c) => ({ ...c, [sizeId ? `${key}:${sizeId}` : key]: event.target.value }))}
      className={`${FIELD_CLASSES} w-24`}
    />
  );

  return (
    <ActionDialog
      title={`Send ${productName}`}
      description="Only stores that already carry it get the stock."
      confirm="Send stock"
      loadingText="Sending…"
      opener={opener}
      onClose={onClose}
      run={run}
      onDone={() => undefined}
      ready={valid && carries}
    >
      <SendTargetSelect value={value} options={options} onChange={(next) => {
          setPreview(null);
          setValue(next);
        }} />
      {ok && stores > 1 ? (
        <SegmentedControl label="How many" value={mode} onChange={setMode} options={[{ value: "same", label: "Same for every store" }, { value: "volume", label: "By volume" }]} />
      ) : null}
      {!ok ? (
        <p role={preview ? "alert" : "status"} className={`text-sm ${preview ? "text-danger" : "text-ink-muted"}`}>
          {preview && "error" in preview ? preview.error : "Checking who carries it…"}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-y-2 text-left">
            <thead className={sized ? "" : "sr-only"}>
              <tr>
                <th scope="col" className="text-sm font-normal text-ink-muted">
                  {byVolume ? "Volume group" : "Each store"}
                </th>
                {sized ? (
                  sizes.map((s) => (
                    <th key={s.id} scope="col" className="text-sm font-normal text-ink-muted">
                      {s.label}
                    </th>
                  ))
                ) : (
                  <th scope="col">Number</th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <th scope="row" className="pr-3 text-sm font-normal text-ink">
                    {r.name}
                  </th>
                  {sized ? sizes.map((s) => <td key={s.id}>{field(r.key, s.id, `${r.name} ${s.label}`)}</td>) : <td>{field(r.key, null, byVolume ? `${r.name} number` : "Number for every store")}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ok ? (
        <p role="status" data-testid="send-reach" className="text-sm text-ink">
          {valid ? reachText(ok.groups, reach, byVolume, scope) : WHOLE}
        </p>
      ) : null}
    </ActionDialog>
  );
}
