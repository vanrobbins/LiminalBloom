// "Printed Dec 1, 2026 · liminalbloom.app": print only, repeated at the corner of every page (globals.css).

import { printedLine } from "@/lib/planograms/print";

export function PrintFooter({ now, timeZone }: { now: string; timeZone: string }) {
  return (
    <p data-print-footer className="hidden text-xs text-ink-muted print:block">
      {printedLine(new Date(now), timeZone)}
    </p>
  );
}
