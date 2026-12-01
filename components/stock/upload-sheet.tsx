// The weekly stock log's one sheet (0.7.4 spec §5.1b): full screen on a phone, a dialog with the preview table
// elsewhere. The steps are in upload-steps.tsx and mount only while this is open.

"use client";

import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Dialog } from "@/components/ui/dialog";

import { UploadSteps, type SavedLog } from "./upload-steps";

type UploadSheetProps = { open: boolean; onOpenChange: (open: boolean) => void; onSaved: (saved: SavedLog) => void };

export function UploadSheet({ open, onOpenChange, onSaved }: UploadSheetProps) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const saved = (log: SavedLog) => {
    onOpenChange(false);
    onSaved(log);
  };
  if (isPhone) {
    return (
      <BottomSheet open={open} onOpenChange={onOpenChange} title="Upload weekly stock log" full>
        <UploadSteps showTable={false} onSaved={saved} />
      </BottomSheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Upload weekly stock log" wide>
      <UploadSteps showTable onSaved={saved} />
    </Dialog>
  );
}
