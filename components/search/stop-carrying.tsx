// Stop carrying (0.7.3 spec §4.1): the confirm names what goes with it ("Removes it from 2 planograms and
// 1 location in this store."), as delete does, and says when an assignment still covers the store. Other
// stores are untouched.

"use client";

import { useState } from "react";

import { stopCarryingPreview, stopCarryingProduct } from "@/app/(app)/products/carry-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import { assignedByText, stopCarryingText } from "@/lib/catalog/reach-text";

type StopCarryingProps = {
  productId: string;
  name: string;
  /** After the product has stopped being carried: the screen reads the list again. */
  onStopped: () => void;
};

export function StopCarrying({ productId, name, onStopped }: StopCarryingProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isStopping, setIsStopping] = useState(false);

  async function open() {
    setIsOpen(true);
    setText(null);
    setNotice(null);
    try {
      const preview = await stopCarryingPreview(productId);
      if (preview.status !== "ok") {
        setNotice(preview.status === "forbidden" ? "Your role can't choose what this store carries." : "This store no longer carries it.");
        return;
      }
      setText([stopCarryingText(preview), preview.hasStock ? "Its stock numbers and history here go too." : "", preview.assignedBy ? assignedByText(preview.assignedBy) : ""].filter(Boolean).join(" "));
    } catch {
      setNotice("Couldn't check where it is placed. Check your connection and try again.");
    }
  }

  async function confirm() {
    setIsStopping(true);
    try {
      const result = await stopCarryingProduct(productId);
      if (result.status === "saved") {
        setIsOpen(false);
        onStopped();
      } else {
        setNotice(
          result.status === "forbidden"
            ? "Your role can't choose what this store carries."
            : result.status === "conflict"
              ? "It was placed again while this ran, so nothing changed. Check where it is placed and try again."
              : "This store no longer carries it.",
        );
      }
    } catch {
      setNotice("Couldn't stop carrying it. Check your connection and try again.");
    } finally {
      setIsStopping(false);
    }
  }

  return (
    <>
      <Button variant="quiet-danger" onClick={() => void open()} className="self-start">
        Stop carrying
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen} title={`Stop carrying ${name}?`} description={text ?? (notice ? undefined : "Checking where it is placed…")}>
        {notice ? (
          <p role="alert" className="text-sm text-danger">
            {notice}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="secondary" autoFocus disabled={isStopping} onClick={() => setIsOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} loading={isStopping} loadingText="Stopping…" disabled={text === null}>
            Stop carrying
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
}
