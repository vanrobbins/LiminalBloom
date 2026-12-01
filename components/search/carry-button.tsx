// Carry: this company store starts carrying a catalog product (0.7.3 spec §4.1). An icon on a card in the
// Whole catalog view; a worded button in the product sheet, where there is room to say it.

"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { carry } from "@/app/(app)/products/carry-actions";
import { Button } from "@/components/ui/button";

type CarryButtonProps = {
  productId: string;
  name: string;
  /** After the product is carried: the screen reads the list again. */
  onCarried: () => void;
  /** The sheet's button carries the word; a card's is an icon. */
  isLabelled?: boolean;
};

export function CarryButton({ productId, name, onCarried, isLabelled = false }: CarryButtonProps) {
  const [isCarrying, setIsCarrying] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function carryIt() {
    setIsCarrying(true);
    setFailed(null);
    try {
      const result = await carry(productId);
      if (result.status === "saved") onCarried();
      else setFailed(result.status === "forbidden" ? "Your role can't choose what this store carries." : "That product is no longer in the catalog.");
    } catch {
      setFailed("Couldn't carry it. Check your connection and try again.");
    } finally {
      setIsCarrying(false);
    }
  }

  return (
    <>
      {isLabelled ? (
        <Button variant="secondary" onClick={carryIt} loading={isCarrying} loadingText="Carrying…" className="self-start">
          Carry
        </Button>
      ) : (
        <Button variant="secondary" icon aria-label={`Carry ${name}`} onClick={carryIt} disabled={isCarrying}>
          <Plus aria-hidden="true" strokeWidth={1.75} className="size-5" />
        </Button>
      )}
      {failed ? (
        // On a card the button sits in its corner, so the message drops below it as a small note.
        <p role="alert" className={isLabelled ? "text-sm text-danger" : "absolute top-full right-0 z-10 mt-1 w-56 rounded border border-line bg-raised p-2 text-sm text-danger"}>
          {failed}
        </p>
      ) : null}
    </>
  );
}
