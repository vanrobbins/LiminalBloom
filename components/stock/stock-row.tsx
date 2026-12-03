// The Stock row under a product's status (0.7.4 spec §5.1): "6 on hand · sold 4 last week" or "No log yet", and one
// muted line when the number and the status disagree, with a one-tap fix for those who may change status. It never
// changes the status on its own and never toasts.

"use client";

import { useState } from "react";

import { changeStatus } from "@/app/(app)/products/status-actions";
import { Button } from "@/components/ui/button";
import { can, type Holder } from "@/lib/access/can";
import type { SizeStock } from "@/lib/products/stock-text";
import { mismatchOf, stockLine } from "@/lib/products/stock-text";
import type { ProductRow } from "@/lib/products/queries";

type StockRowProps = {
  product: ProductRow;
  member: Holder;
  onChanged: (product: ProductRow) => void;
  /** Sizes with their stock, to read after the on hand number; leave out where a Sizes row already shows them. */
  sizes?: readonly SizeStock[];
};

export function StockRow({ product, member, onChanged, sizes }: StockRowProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const hint = mismatchOf(product.stock, product.status);

  async function fix(status: "in_stock" | "sold_out") {
    setIsSaving(true);
    setProblem("");
    try {
      const result = await changeStatus(product.id, product.statusVersion, status);
      if (result.status === "saved") return onChanged({ ...product, status, statusVersion: result.version });
      if (result.status === "forbidden") return setProblem("Your role can't make that change.");
      if (result.product) onChanged(result.product);
      setProblem("Changed on another device. The current status is shown.");
    } catch {
      setProblem("Couldn't save the status. Check your connection and try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div data-stock-row className="flex flex-col gap-1">
      <p className="text-ink">
        <span className="font-semibold">Stock</span> <span className="text-ink-muted tabular-nums">{stockLine(product.stock, sizes)}</span>
      </p>
      <div aria-live="polite">
        {problem ? (
          <p className="text-sm text-danger">{problem}</p>
        ) : hint ? (
          <p data-stock-hint className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
            <span>{hint.text}</span>
            {can(member, "products.stock") ? (
              <Button variant="ghost" onClick={() => void fix(hint.fix.status)} disabled={isSaving}>
                {hint.fix.label}
              </Button>
            ) : null}
          </p>
        ) : null}
      </div>
    </div>
  );
}
