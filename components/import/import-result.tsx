// Step 4 of the product import: what came in, and every row that did not (0.8.6 spec §4.1 step 4).

"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { SkippedRow } from "@/lib/import/check";
import { importedText, notImportedText } from "@/lib/import/text";

import { SkippedList } from "./import-preview";

type ImportResultProps = {
  imported: number;
  /** The preview's skipped rows, then any the server found. Sorted by row. */
  notImported: SkippedRow[];
  kind: "store" | "company";
  onAnother: () => void;
};

export function ImportResult({ imported, notImported, kind, onAnother }: ImportResultProps) {
  const rows = [...notImported].sort((a, b) => a.row - b.row);
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-lg font-semibold text-ink">
        {importedText(imported)}
      </p>
      {kind === "company" && imported > 0 ? <p className="text-ink-muted">Assign them to stores from the catalog.</p> : null}
      {rows.length > 0 ? (
        <section aria-label="Not imported" className="flex flex-col gap-2">
          <h3 className="font-semibold text-ink">{notImportedText(rows.length)}</h3>
          <SkippedList rows={rows} label="Rows not imported" />
        </section>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild>
          {kind === "company" ? <Link href="/company/catalog">Go to the catalog</Link> : <Link href="/products?sort=added">See them in Products</Link>}
        </Button>
        <Button variant="secondary" onClick={onAnother}>
          Import another file
        </Button>
      </div>
    </div>
  );
}
