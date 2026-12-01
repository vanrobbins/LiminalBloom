// "Carry all 4 colorways" (0.7.4 spec §12.2): a company store's Whole catalog view carries a whole style in one write.

"use client";

import { useState } from "react";

import { carryStyleAction } from "@/app/(app)/products/carry-actions";
import { Button } from "@/components/ui/button";

type CarryStyleButtonProps = { styleId: string; colorways: number; onCarried: () => void };

export function CarryStyleButton({ styleId, colorways, onCarried }: CarryStyleButtonProps) {
  const [isCarrying, setIsCarrying] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function carryAll() {
    setIsCarrying(true);
    setFailed(null);
    try {
      const result = await carryStyleAction(styleId);
      if (result.status === "saved") onCarried();
      else setFailed(result.status === "forbidden" ? "Your role can't choose what this store carries." : "That style is no longer in the catalog.");
    } catch {
      setFailed("Couldn't carry them. Check your connection and try again.");
    } finally {
      setIsCarrying(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={carryAll} loading={isCarrying} loadingText="Carrying…" className="self-start">
        Carry all {colorways} colorways
      </Button>
      {failed ? <p role="alert" className="text-sm text-danger">{failed}</p> : null}
    </>
  );
}
