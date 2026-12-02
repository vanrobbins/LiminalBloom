// /products/stock-log (0.7.4 spec §5.1b): "This week's log" card with Upload log (stock.report only), then the past
// logs. Read-only for everyone else with `view`.

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { StockLogEntry, ThisWeek } from "@/lib/stock/stock-logs";
import { thisWeekText } from "@/lib/stock/history-text";
import { pluralize } from "@/lib/stock/text";
import { weekLabel } from "@/lib/stock/week";

import { LogList } from "./log-list";
import { UploadSheet } from "./upload-sheet";
import type { SavedLog } from "./upload-steps";

type StockLogScreenProps = { thisWeek: ThisWeek; logs: StockLogEntry[]; zone: string; canUpload: boolean };

export function StockLogScreen({ thisWeek, logs, zone, canUpload }: StockLogScreenProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [saved, setSaved] = useState("");
  const { due, state } = thisWeekText(thisWeek, zone);

  function onSaved(log: SavedLog) {
    const late = log.late ? " This week is older than a log already sent, so on hand was not changed." : "";
    setSaved(`Saved the log for ${weekLabel(log.week)}: ${pluralize(log.lines, "line")}.${late}`);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <section aria-labelledby="this-week-heading" className="flex flex-col gap-3">
          <h2 id="this-week-heading" className="text-lg font-semibold text-ink">
            This week&apos;s log
          </h2>
          <p data-this-week className="text-ink">
            {due}. <span className={thisWeek.sent ? "text-ink-muted" : "font-semibold"}>{state}</span>
          </p>
          {canUpload ? (
            <div className="self-start">
              <Button onClick={() => setIsOpen(true)}>Upload log</Button>
            </div>
          ) : null}
          <p role="status" aria-live="polite" className={saved ? "text-sm text-ink" : "sr-only"}>
            {saved}
          </p>
        </section>
      </Card>
      <section aria-labelledby="past-logs-heading" className="flex flex-col gap-3">
        <h2 id="past-logs-heading" className="text-lg font-semibold text-ink">
          Past logs
        </h2>
        <LogList logs={logs} zone={zone} />
      </section>
      {canUpload ? <UploadSheet open={isOpen} onOpenChange={setIsOpen} onSaved={onSaved} /> : null}
    </div>
  );
}
