// One past log's lines, searchable (0.7.4 spec §5.1b): a sheet on a phone, a dialog elsewhere. 50 at a time.

"use client";

import { useEffect, useRef, useState } from "react";

import { stockLogLinesAction } from "@/app/(app)/products/stock-log/actions";
import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { StockLog, StockLogLine } from "@/lib/stock/history";
import { weekLabel } from "@/lib/stock/week";

const figure = (value: number | null) => (value === null ? "–" : value.toLocaleString("en-US"));
const nameOf = (l: StockLogLine) => [l.name, l.color, l.sizeLabel].filter(Boolean).join(" · ");

function Lines({ log }: { log: StockLog }) {
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<StockLogLine[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  async function load(text: string, offset: number) {
    const ticket = ++latest.current;
    setFailed(false);
    try {
      const page = await stockLogLinesAction(log.id, text, offset);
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
    // load reads only the log and the ticket; the query is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        Sent by {log.submittedByName}. {log.state === "replaced" ? "Replaced by a later upload." : ""}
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

export function LogLines({ log, onClose }: { log: StockLog; onClose: () => void }) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const title = `Week of ${weekLabel(log.weekStart)}`;
  const change = (open: boolean) => (open ? null : onClose());
  if (isPhone) {
    return (
      <BottomSheet open onOpenChange={change} title={title} tall>
        <Lines log={log} />
      </BottomSheet>
    );
  }
  return (
    <Dialog open onOpenChange={change} title={title}>
      <Lines log={log} />
    </Dialog>
  );
}
