// A catalog product's stock in stores (0.7.4 spec §5.4, §4.2): each store that carries it with its number and last week's
// sales, header totals, Send stock for `company.stock` holders (the sheet only renders this for them), the result line of
// the last send and the product's sent history (last 20). A regional manager's rows are their region's.

"use client";

import { useCallback, useEffect, useState } from "react";

import { productStockAction, type StockReadReply } from "@/app/(app)/company/catalog/stock-actions";
import { Button } from "@/components/ui/button";
import { sentRowText, stockTotalsText } from "@/lib/stock/reach-text";

import { SendStockDialog } from "./send-stock-dialog";
import type { SendOptions } from "./send-target-select";

const n = (value: number) => value.toLocaleString("en-US");
const day = (at: Date) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(at);

export function StockSection({ productId, name, options }: { productId: string; name: string; options: SendOptions }) {
  const [read, setRead] = useState<StockReadReply | "error" | null>(null);
  const [reloads, setReloads] = useState(0);
  const [sending, setSending] = useState<{ opener: HTMLElement | null } | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const reload = useCallback(() => setReloads((count) => count + 1), []);

  useEffect(() => {
    let current = true;
    productStockAction(productId)
      .then((reply) => current && setRead(reply))
      .catch(() => current && setRead("error"));
    return () => {
      current = false;
    };
  }, [productId, reloads]);

  // A store's new log or another admin's send shows up when the person comes back to the tab, without a Loading flash.
  useEffect(() => {
    const again = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
    };
  }, [reload]);

  const heading = `stock-heading-${productId}`;
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id={heading} className="font-semibold text-ink">
          Stock in stores
        </h3>
        <Button variant="secondary" onClick={(event) => setSending({ opener: event.currentTarget })}>
          Send stock
        </Button>
      </div>
      {result ? (
        <p role="status" data-testid="send-result" className="text-ink">
          {result}
        </p>
      ) : null}
      {read === null ? <p className="text-ink-muted">Loading…</p> : null}
      {read === "error" ? (
        <p role="alert" className="text-danger">
          Couldn&apos;t load the stock. Check your connection and try again.
        </p>
      ) : null}
      {read && read !== "error" && read.status !== "ok" ? <p className="text-ink-muted">Stock isn&apos;t available for this product.</p> : null}
      {read && read !== "error" && read.status === "ok" ? (
        <>
          <p className="text-ink-muted">{stockTotalsText(read.stock.totals)}</p>
          {read.stock.stores.length === 0 ? (
            <p className="text-ink-muted">No store carries it yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line-subtle">
              {read.stock.stores.map((s) => (
                <li key={s.storeId} className="flex flex-col gap-0.5 py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-medium text-ink wrap-break-word">{s.storeName}</span>
                    <span className="text-ink">{s.onHand === null ? "No log yet" : `${n(s.onHand)} on hand`}</span>
                  </div>
                  <p className="text-sm text-ink-muted">
                    {s.soldLastWeek !== null ? `Sold ${n(s.soldLastWeek)} last week` : s.loggedLastWeek ? "No sales in last week's log" : "No log last week"}
                    {s.sizes.filter((z) => z.quantity !== null).map((z) => ` · ${z.label}: ${n(z.quantity ?? 0)}`).join("")}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <h4 className="mt-1 text-sm font-semibold text-ink">Sent</h4>
          {read.sent.length === 0 ? (
            <p className="text-ink-muted">Nothing sent yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line-subtle" aria-label="Sent history">
              {read.sent.map((row) => (
                <li key={row.id} className="py-2 text-sm text-ink">
                  {day(row.createdAt)} · {row.targetName} · {sentRowText(row)} · {row.actorName}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
      {sending ? (
        <SendStockDialog
          productId={productId}
          productName={name}
          options={options}
          opener={sending.opener}
          onClose={() => setSending(null)}
          onSent={(text) => {
            setResult(text);
            reload();
          }}
        />
      ) : null}
    </section>
  );
}
