// The searchable lines of one stock log, 50 at a time (0.7.4 spec §5.1b). `load` is the screen's own read: the store's
// (log-lines.tsx) or a company reader's (company/weekly-log-sheet.tsx).

"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { StockLogLine } from "@/lib/stock/stock-logs";

const figure = (value: number | null) => (value === null ? "–" : value.toLocaleString("en-US"));
const nameOf = (l: StockLogLine) => [l.name, l.color, l.sizeLabel].filter(Boolean).join(" · ");

export type LinesPage = { lines: StockLogLine[]; hasMore: boolean };

/** `load` returns null when the read is refused. */
export function LinesList({ note, load: read }: { note: string; load: (query: string, offset: number) => Promise<LinesPage | null> }) {
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<StockLogLine[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  async function load(text: string, offset: number) {
    const ticket = ++latest.current;
    setFailed(false);
    try {
      const page = await read(text, offset);
      if (ticket !== latest.current) return;
      if (!page) return setFailed(true);
      setLines((was) => (offset === 0 || !was ? page.lines : [...was, ...page.lines]));
      setHasMore(page.hasMore);
    } catch {
      if (ticket === latest.current) setFailed(true);
    }
  }

  // The first page now, and a new search 300 ms after typing stops.
  useEffect(() => {
    const timer = setTimeout(() => void load(query, 0), query === "" ? 0 : 300);
    return () => clearTimeout(timer);
    // load reads only the ticket and the reader; the query is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        {note}
      </p>
      <Input label="Search this log" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      {failed ? (
        <p role="alert" className="text-danger">
          Couldn&apos;t load the lines. Check your connection and try again.
        </p>
      ) : lines === null ? (
        <p className="text-ink-muted">Loading…</p>
      ) : lines.length === 0 ? (
        <p className="text-ink-muted">{query ? "No lines match." : "This log has no lines."}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line-subtle">
          {lines.map((l, i) => (
            <li key={`${l.productId}-${l.sizeLabel ?? ""}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
              <span className="min-w-0 text-ink wrap-break-word">{nameOf(l)}</span>
              <span className="text-sm text-ink-muted tabular-nums">
                On hand {figure(l.onHand)} · Sold {figure(l.sold)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {hasMore ? (
        <div className="self-start">
          <Button variant="secondary" onClick={() => void load(query, lines?.length ?? 0)}>
            Show more
          </Button>
        </div>
      ) : null}
    </div>
  );
}
