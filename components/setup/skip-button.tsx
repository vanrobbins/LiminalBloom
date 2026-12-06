// Skip for now / Not now / Undo skip (0.8.9 spec §5.1). The server decides again with the step's switch; a refusal shows in words.

"use client";

import { useState, useTransition } from "react";

import { skipSetupStep, unskipSetupStep } from "@/app/(app)/setup/actions";
import { Button } from "@/components/ui/button";
import type { StepKey } from "@/lib/setup/words";

type SkipButtonProps = { step: StepKey; undo?: boolean; optional?: boolean };

export function SkipButton({ step, undo = false, optional = false }: SkipButtonProps) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);

  function run() {
    setNotice(null);
    start(async () => {
      try {
        const reply = await (undo ? unskipSetupStep(step) : skipSetupStep(step));
        if (reply.status === "refused") setNotice(reply.message);
      } catch {
        setNotice("Couldn't reach the server. Try again.");
      }
    });
  }

  return (
    <>
      <Button variant="secondary" onClick={run} loading={pending} loadingText={undo ? "Undoing…" : "Skipping…"} className="max-sm:w-full">
        {undo ? "Undo skip" : optional ? "Not now" : "Skip for now"}
      </Button>
      {notice ? (
        <p role="status" className="text-sm text-danger">
          {notice}
        </p>
      ) : null}
    </>
  );
}
