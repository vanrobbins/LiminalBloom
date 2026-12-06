// The steps of /setup as one ordered list (0.8.9 spec §5.1). The first open step is expanded; the other open ones fold
// (`Fold`, controlled) so one step's buttons are on screen on a phone. `/setup#<step>` scrolls to and expands that step.

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Fold } from "@/components/ui/fold";
import { progressLine, type SetupProgress } from "@/lib/setup/steps";
import { isStepKey } from "@/lib/setup/words";

import { SkipRestDialog } from "./skip-rest-dialog";
import { SetupBody, SetupLine } from "./setup-step";

export function SetupList({ progress, storeName }: { progress: SetupProgress; storeName: string }) {
  const { steps, remaining } = progress;
  const firstOpen = steps.find((s) => s.state === "open" || s.state === "waiting")?.key ?? null;
  const [picked, setExpanded] = useState<string | null>(firstOpen);
  // The step just skipped is now a line, so nothing would be open: fall back to the first open one. null is "all folded" by choice.
  const expanded = picked !== null && !steps.some((s) => s.key === picked && (s.state === "open" || s.state === "waiting")) ? firstOpen : picked;
  const skippable = steps.filter((s) => !s.optional && s.canSkip && (s.state === "open" || s.state === "waiting")).length;

  // A link from the Hub names a step in the hash; it opens that one (and wins over the default).
  useEffect(() => {
    const key = window.location.hash.slice(1);
    if (!isStepKey(key)) return;
    // After the first paint, so the server-rendered list matches and the hash only then opens its step.
    const timer = window.setTimeout(() => {
      setExpanded(key);
      document.getElementById(key)?.scrollIntoView({ block: "start" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (steps.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-ink">Nothing here needs your role.</p>
        <Button asChild>
          <Link href="/home">Go to Hub</Link>
        </Button>
      </div>
    );
  }

  const wait = (key: string) => steps.find((s) => s.key === key)?.state === "waiting";
  return (
    <>
      {progress.required > 0 ? <p className="mb-3 text-sm text-ink-muted">{progressLine(progress)}</p> : null}
      <ol className="flex flex-col divide-y divide-line-subtle border-y border-line-subtle">
        {steps.map((step, i) => (
          <li key={step.key} id={step.key} className="scroll-mt-16">
            {step.state === "done" || step.state === "skipped" ? (
              <SetupLine step={step} number={i + 1} />
            ) : (
              <Fold
                title={`${i + 1}. ${step.title}`}
                summary={step.optional ? "Optional" : step.key === progress.next ? "Next" : wait(step.key) ? "Waiting" : undefined}
                open={expanded === step.key}
                onToggle={() => setExpanded(expanded === step.key ? null : step.key)}
              >
                <SetupBody step={step} />
              </Fold>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        {remaining === 0 && progress.required > 0 ? <p className="text-ink sm:mr-auto">{storeName} is set up.</p> : null}
        {skippable >= 2 ? <SkipRestDialog count={skippable} /> : null}
        <Button asChild variant={remaining === 0 && progress.required > 0 ? "primary" : "secondary"} className="max-sm:w-full">
          <Link href="/home">Go to Hub</Link>
        </Button>
      </div>
    </>
  );
}
