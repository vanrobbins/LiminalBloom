// One past log's lines, searchable (0.7.4 spec §5.1b): a sheet on a phone, a dialog elsewhere. 50 at a time.

"use client";

import { stockLogLinesAction } from "@/app/(app)/products/stock-log/actions";
import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Dialog } from "@/components/ui/dialog";
import type { StockLog } from "@/lib/stock/stock-logs";
import { weekLabel } from "@/lib/stock/week";

import { LinesList } from "./lines-list";

function Lines({ log }: { log: StockLog }) {
  const note = `Sent by ${log.submittedByName}. ${log.state === "replaced" ? "Replaced by a later upload." : ""}`;
  return <LinesList note={note} load={(query, offset) => stockLogLinesAction(log.id, query, offset)} />;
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
