// A zone on paper (0.7.6 spec §6.3): the planograms that are published, each starting a page, with the ones that are
// not listed first, or a line saying there is nothing. Plain data in, so it renders the same in a test.

import { capLine, emptyZoneLine, unpublishedLine } from "@/lib/planograms/print";

import { PrintablePlanogram, type PrintablePlanogramProps } from "./printable-planogram";

export type ZonePrintProps = {
  zoneName: string;
  /** Published planograms in print order, already cut to the cap. */
  planograms: readonly Omit<PrintablePlanogramProps, "first">[];
  /** How many published planograms the zone has before the cap. */
  total: number;
  /** Names of the zone's planograms with no published version. */
  unpublished: readonly string[];
};

export function ZonePrint({ zoneName, planograms, total, unpublished }: ZonePrintProps) {
  const missing = unpublishedLine(unpublished);
  return (
    <div className="flex flex-col gap-6">
      {planograms.length === 0 ? <p className="text-ink">{emptyZoneLine(zoneName)}</p> : null}
      {missing ? <p data-print-unpublished className="text-sm text-ink">{missing}</p> : null}
      {total > planograms.length ? <p className="text-sm text-ink-muted">{capLine(planograms.length, total)}</p> : null}
      {planograms.map((p, i) => (
        <PrintablePlanogram key={p.scope.fixtureId} {...p} first={i === 0} />
      ))}
    </div>
  );
}
