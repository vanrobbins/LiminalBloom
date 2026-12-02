// One store's sent weekly log, read-only (0.7.9 F-S1): a sheet on a phone, a dialog elsewhere, with the same searchable
// lines as the store's own log screen. The company reader's action checks the store and the report again.

"use client";

import { companyLogLinesAction } from "@/app/(app)/company/weekly-actions";
import { LinesList } from "@/components/stock/lines-list";
import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Dialog } from "@/components/ui/dialog";
import { weekStartLabel } from "@/lib/stock/week";

/** `week` is the week the row was read for, so the title never follows a later pick. */
export type OpenLog = { storeId: string; storeName: string; reportId: string; by: string; week: string };

export function WeeklyLogSheet({ log, onClose }: { log: OpenLog; onClose: () => void }) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const title = `${log.storeName} · weekly log, week of ${weekStartLabel(log.week)}`;
  const change = (open: boolean) => (open ? null : onClose());
  const body = <LinesList note={`Sent by ${log.by}.`} load={(query, offset) => companyLogLinesAction(log.storeId, log.reportId, query, offset)} />;
  if (isPhone) {
    return (
      <BottomSheet open onOpenChange={change} title={title} tall>
        {body}
      </BottomSheet>
    );
  }
  return (
    <Dialog open onOpenChange={change} title={title}>
      {body}
    </Dialog>
  );
}
