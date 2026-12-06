// One step of /setup (0.8.9 spec §5.1). A done or skipped step is one line; an open or waiting one shows its why line,
// its actions and Skip. Every state has an icon and a word, never colour alone.

import { CircleCheck, SkipForward } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { SetupStep } from "@/lib/setup/steps";

import { SkipButton } from "./skip-button";

const ICON = { "aria-hidden": true, strokeWidth: 1.75, className: "size-5 shrink-0" } as const;
const LINE = "flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 py-1";
// Below sm the status drops under the title, full width; words never break mid-word.
const STATUS = "order-last w-full sm:order-none text-sm text-ink-muted [overflow-wrap:normal] [word-break:normal] sm:w-auto sm:min-w-0 sm:flex-1";

/** A finished or skipped step: one line. */
export function SetupLine({ step, number }: { step: SetupStep; number: number }) {
  if (step.state === "skipped") {
    return (
      <div className={LINE}>
        <SkipForward {...ICON} className="size-5 shrink-0 text-ink-muted" />
        <span className="min-w-0 flex-1 font-medium text-ink sm:flex-none">
          {number}. {step.title}
        </span>
        <span className={STATUS}>Skipped by {step.skippedByName}</span>
        <SkipButton step={step.key} undo />
      </div>
    );
  }
  return (
    <div className={LINE}>
      <CircleCheck {...ICON} className="size-5 shrink-0 text-ink" />
      <span className="min-w-0 flex-1 font-medium text-ink sm:flex-none">
        {number}. {step.title}
      </span>
      <span className={STATUS}>Done{step.detail ? ` · ${step.detail}` : ""}</span>
      <Link href={step.openHref} aria-label={`Open ${step.title}`} className="inline-flex min-h-11 items-center text-sm text-ink underline">
        Open
      </Link>
    </div>
  );
}

/** What an open or waiting step shows when expanded. */
export function SetupBody({ step }: { step: SetupStep }) {
  return (
    <>
      <p className="text-sm text-ink-muted">{step.why}</p>
      {step.state === "waiting" && step.detail ? <p className="text-sm text-ink">{step.detail}</p> : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {step.actions.map((action, i) => (
          <Button key={action.href + action.label} variant={i === 0 && step.state === "open" ? "primary" : "secondary"} asChild className="max-sm:w-full">
            <Link href={action.href}>{action.label}</Link>
          </Button>
        ))}
        {step.canSkip ? <SkipButton step={step.key} optional={step.optional} /> : null}
      </div>
    </>
  );
}
