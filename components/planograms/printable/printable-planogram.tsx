// One planogram as paper (0.7.6 spec §6.1), used by the print pages and the public share page. Plain data in: no
// member, no server-only imports, so it can render for someone with no session. Each face is its own page (a table set
// or a frame run is one combined block), drawn at a fixed print width, with its product key under it.

"use client";

import { itemsFromSnapshot } from "@/components/planograms/grid-items";
import { PlanogramGrid } from "@/components/planograms/planogram-grid";
import { adjustmentLine, dueLine, keyRows, printWidthInches, sourceLine, type PrintSource } from "@/lib/planograms/print";
import { combinedBlocks, singleBlock } from "@/lib/planograms/set-grid";
import type { PlanogramFace, PlanogramScope, ProductLook, SnapshotEntry } from "@/lib/planograms/types";

import { ProductKey } from "./product-key";

export type PrintablePlanogramProps = {
  storeName: string;
  zoneName: string | null;
  scope: PlanogramScope;
  source: PrintSource;
  dueDate: string | null;
  /** When the published Quick Adjust applied to `entries` was published (ISO), or null. */
  adjustmentAt: string | null;
  entries: readonly SnapshotEntry[];
  looks: Readonly<Record<string, ProductLook>>;
  /** Spot keys a published Quick Adjust put a product on (`replacedSpots`), for the key's "(Quick Adjust)". */
  replaced?: readonly string[];
  /** Sold-out marks on the key: the published view only. */
  marks?: boolean;
  options: { key: boolean };
  timeZone: string;
  /** False when something already on the document comes before this planogram's first face (a zone print). */
  first?: boolean;
};

type Unit = { id: string; heading: string; faces: PlanogramFace[] };

function unitsOf(scope: PlanogramScope): Unit[] {
  if (scope.isSet) return [{ id: "set", heading: scope.isRun ? "Run" : "Table set", faces: scope.faces }];
  return scope.faces.map((f) => ({ id: f.faceId, heading: f.label, faces: [f] }));
}

const noop = () => {};

export function PrintablePlanogram({ storeName, zoneName, scope, source, dueDate, adjustmentAt, entries, looks, replaced = [], marks = false, options, timeZone, first = true }: PrintablePlanogramProps) {
  const items = itemsFromSnapshot(entries, looks, marks, new Set(replaced));
  const lines = [sourceLine(source, timeZone), dueLine(dueDate), source.kind === "published" ? adjustmentLine(adjustmentAt, timeZone) : null].filter(Boolean);
  const units = unitsOf(scope);
  const title = [storeName, zoneName, scope.fixtureName].filter(Boolean).join(" · ");
  return (
    <article data-print-planogram className="flex flex-col gap-6">
      {units.map((unit, i) => {
        const layout = scope.isSet ? combinedBlocks(scope) : singleBlock(unit.faces[0]);
        return (
          <section key={unit.id} data-print-face {...(first && i === 0 ? {} : { "data-print-break": "" })} className="flex flex-col gap-3">
            <header className="flex flex-col gap-1">
              {/* One h1 per planogram; each later page repeats the title as a line, so a loose page still says whose it is. */}
              {i === 0 ? <h1 className="text-lg font-semibold text-ink">{title}</h1> : <p className="text-lg font-semibold text-ink">{title}</p>}
              <p data-print-lines className="text-sm text-ink-muted">{lines.join(" · ")}</p>
              {scope.faces.length > 1 && !scope.isSet ? <h2 className="text-base font-medium text-ink">{unit.heading}</h2> : null}
            </header>
            <div data-print-grid style={{ "--print-w": `${printWidthInches(layout)}in` } as React.CSSProperties} className="max-w-full">
              <PlanogramGrid
                layout={layout}
                items={items.filter((it) => unit.faces.some((f) => f.faceId === it.faceId))}
                label={`${scope.fixtureName}, ${unit.heading}`}
                onSelect={noop}
                readOnly
                fit
              />
            </div>
            {options.key ? <ProductKey label={`${scope.fixtureName}, ${unit.heading}, product key`} rows={keyRows(entries, unit.faces, looks, new Set(replaced), marks)} /> : null}
          </section>
        );
      })}
    </article>
  );
}
