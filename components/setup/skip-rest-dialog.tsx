// "Skip the rest" (0.8.9 spec §5.1): one confirm; Cancel has the focus. The server works out which steps are skipped.

"use client";

import { Dialog as RadixDialog } from "radix-ui";
import { useState, useTransition } from "react";

import { skipRemainingSteps } from "@/app/(app)/setup/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";

export function SkipRestDialog({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);

  function confirm() {
    setNotice(null);
    start(async () => {
      try {
        const reply = await skipRemainingSteps();
        if (reply.status === "ok") setOpen(false);
        else setNotice(reply.message);
      } catch {
        setNotice("Couldn't reach the server. Try again.");
      }
    });
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} className="max-sm:w-full">
        Skip the rest
      </Button>
      {open ? (
        <Dialog open onOpenChange={(isOpen) => !isOpen && setOpen(false)} title={`Skip the ${count} steps left?`} description="You can undo any of them here.">
          {notice ? (
            <p role="status" className="text-sm text-danger">
              {notice}
            </p>
          ) : null}
          <DialogFooter>
            <RadixDialog.Close asChild>
              <Button variant="secondary" autoFocus>
                Cancel
              </Button>
            </RadixDialog.Close>
            <Button onClick={confirm} loading={pending} loadingText="Skipping…">
              Skip the rest
            </Button>
          </DialogFooter>
        </Dialog>
      ) : null}
    </>
  );
}
