// Step 3 of the product import: every row Ready or Skipped with its reason (0.8.6 spec §4.1 step 3, §6).
// One list: stacked cards on a phone, a row of columns from 768 px. Skipped first, then Ready 50 at a time.
// A skipped row says so with an icon and words, never colour alone.

"use client";

import { CircleAlert } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { CheckResult, ReadyRow, SkippedRow } from "@/lib/import/check";
import type { CatalogCategory } from "@/lib/import/fields";
import { PREVIEW_PAGE } from "@/lib/import/limits";
import { formatPrice } from "@/lib/products/price";
import { IMPORT_TEXT, rowLabel, summaryText } from "@/lib/import/text";

const priceText = (cents: number | null) => (cents === null ? "" : formatPrice(cents));

const GRID = "md:grid md:grid-cols-[4.5rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_5rem_minmax(0,1.5fr)] md:items-center md:gap-3";

/** The skipped rows as a plain list: Row N, name, reason. Used for the preview and "Not imported". */
export function SkippedList({ rows, label }: { rows: SkippedRow[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-col divide-y divide-line-subtle rounded-lg border border-line-subtle">
      {rows.map((s) => (
        <li key={s.row} className="flex flex-col gap-1 px-3 py-2 text-sm">
          <span className="text-ink">
            {rowLabel(s.row)} · {s.name || IMPORT_TEXT.noName}
          </span>
          <span className="inline-flex items-start gap-1.5 text-danger">
            <CircleAlert aria-hidden="true" strokeWidth={1.75} className="mt-0.5 size-4 shrink-0" />
            <span>{s.reason}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

type ImportPreviewProps = { result: CheckResult; categories: CatalogCategory[] };

export function ImportPreview({ result, categories }: ImportPreviewProps) {
  const [shown, setShown] = useState(PREVIEW_PAGE);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const visible = result.ready.slice(0, shown);
  const cell = (r: ReadyRow) => ("id" in r.category ? (categoryName.get(r.category.id) ?? "") : r.category.newName);
  return (
    <div className="flex flex-col gap-4">
      <p data-import-totals className="font-semibold text-ink">
        {summaryText(result.ready.length, result.skipped.length, result.newCategories)}
      </p>
      {result.ready.length === 0 ? <p className="text-danger">{IMPORT_TEXT.nothingToImport}</p> : null}
      {result.skipped.length > 0 ? (
        <section aria-label={IMPORT_TEXT.skipped} className="flex flex-col gap-2">
          <h3 className="font-semibold text-ink">{IMPORT_TEXT.skipped}</h3>
          <SkippedList rows={result.skipped} label="Skipped rows" />
        </section>
      ) : null}
      {result.ready.length > 0 ? (
        <section aria-label={IMPORT_TEXT.ready} className="flex flex-col gap-2">
          <h3 className="font-semibold text-ink">{IMPORT_TEXT.ready}</h3>
          <div className="overflow-x-auto rounded-lg border border-line-subtle">
            <div aria-hidden="true" className={`hidden bg-surface px-3 py-2 text-sm font-medium text-ink-muted ${GRID}`}>
              <span>Row</span>
              <span>Name</span>
              <span>Style number</span>
              <span>Category</span>
              <span>Color</span>
              <span className="text-right">Price</span>
              <span>Result</span>
            </div>
            <ul aria-label="Ready rows" className="divide-y divide-line-subtle">
              {visible.map((r) => (
                <li key={r.row} className={`flex flex-col gap-0.5 px-3 py-2 text-sm text-ink ${GRID}`}>
                  <span className="text-ink-muted md:text-ink">{rowLabel(r.row)}</span>
                  <span className="font-medium md:font-normal">{r.name}</span>
                  <span className="text-ink-muted md:text-ink">{r.styleNumber ? <span className="sr-only">Style number: </span> : null}{r.styleNumber ?? ""}</span>
                  <span>
                    <span className="sr-only">Category: </span>
                    {cell(r)}
                    {"newName" in r.category ? <span className="ml-2 rounded border border-line px-1.5 text-xs text-ink-muted">{IMPORT_TEXT.newCategory}</span> : null}
                  </span>
                  <span><span className="sr-only">Color: </span>{r.color}</span>
                  <span className="tabular-nums md:text-right"><span className="sr-only">Price: </span>{priceText(r.priceCents)}</span>
                  <span className="text-ink-muted">{IMPORT_TEXT.ready}</span>
                </li>
              ))}
            </ul>
          </div>
          {result.ready.length > shown ? (
            <div className="self-start">
              <Button variant="secondary" onClick={() => setShown(shown + PREVIEW_PAGE)}>
                Show {Math.min(PREVIEW_PAGE, result.ready.length - shown)} more
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
