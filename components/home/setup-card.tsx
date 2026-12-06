// Card 1, "Set up the store" (0.8.9 spec §4.5): the walkthrough's summary. A progress line, the viewer's open required steps
// as linked rows (a waiting one says why), and Continue setup. The loader hides the card once every required step is done or skipped.

import { ListChecks } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { CARD_TITLE } from "@/lib/home/card-text";
import { progressLine, type SetupProgress } from "@/lib/setup/steps";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

const ROWS_SHOWN = 5;

export function SetupCard({ setup }: { setup: SetupProgress }) {
  const open = setup.steps.filter((s) => !s.optional && (s.state === "open" || s.state === "waiting"));
  return (
    <HomeCard title={CARD_TITLE.setup} icon={ListChecks}>
      <p className="mb-1 text-sm text-ink-muted">{progressLine(setup)}</p>
      <ul className="flex flex-col divide-y divide-line-subtle">
        {open.slice(0, ROWS_SHOWN).map((step) => (
          <li key={step.key}>
            <Link href={`/setup#${step.key}`} className="flex min-h-11 items-center justify-between gap-2 py-2 text-ink wrap-break-word motion-safe:active:bg-line-subtle">
              <span className="min-w-0">
                {step.title}
                {step.state === "waiting" && step.detail ? <span className="block text-sm text-ink-muted">{step.detail}</span> : null}
              </span>
              <RowChevron />
            </Link>
          </li>
        ))}
      </ul>
      <Button asChild className="mt-3 w-full sm:w-auto">
        <Link href="/setup">Continue setup</Link>
      </Button>
    </HomeCard>
  );
}
