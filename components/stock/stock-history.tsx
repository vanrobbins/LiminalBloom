// A product's Stock history (0.7.4 spec §5.1): the last 10 movements, newest first, "Show more" for older ones.
// Anyone with `view` reads it. Loaded when the sheet or page opens; key it by product so a switch starts afresh.

"use client";

import { useEffect, useState } from "react";

import { stockHistoryAction } from "@/app/(app)/products/stock-log/actions";
import { Button } from "@/components/ui/button";
import type { StockMovementRow } from "@/lib/stock/history";
import { movementText } from "@/lib/stock/history-text";

type Loaded = { rows: StockMovementRow[]; hasMore: boolean; zone: string };

export function StockHistory({ productId }: { productId: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  async function load(offset: number) {
    setIsLoading(true);
    setFailed(false);
    try {
      const next = await stockHistoryAction(productId, offset);
      if (!next) return setFailed(true);
      setData((was) => (offset === 0 || !was ? next : { ...next, rows: [...was.rows, ...next.rows] }));
    } catch {
      setFailed(true);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => void load(0), 0);
    return () => clearTimeout(timer);
    // Once per product: the parent keys this component by it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section aria-labelledby={`stock-history-${productId}`} data-stock-history className="flex flex-col gap-2">
      <h3 id={`stock-history-${productId}`} className="font-semibold text-ink">
        Stock history
      </h3>
      {failed ? (
        <p role="alert" className="text-sm text-danger">
          Couldn&apos;t load the history. Check your connection and try again.
        </p>
      ) : data === null ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : data.rows.length === 0 ? (
        <p className="text-sm text-ink-muted">Nothing logged yet.</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm text-ink">
          {data.rows.map((row) => (
            <li key={row.id} className="tabular-nums">{movementText(row, data.zone)}</li>
          ))}
        </ul>
      )}
      {data?.hasMore ? (
        <div className="self-start">
          <Button variant="secondary" onClick={() => void load(data.rows.length)} loading={isLoading} loadingText="Loading…">
            Show more
          </Button>
        </div>
      ) : null}
      {failed && data === null ? (
        <div className="self-start">
          <Button variant="secondary" onClick={() => void load(0)}>
            Try again
          </Button>
        </div>
      ) : null}
    </section>
  );
}
