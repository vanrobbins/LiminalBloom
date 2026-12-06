// Step 2 of the product import: which column is which (0.8.6 spec §4.1 step 2). The guess is filled in; any field
// can be re-pointed or skipped, and Category can be one choice for every row. A column another field uses moves.

"use client";

import { Label } from "radix-ui";
import { useId } from "react";

import { FIELD_CLASSES } from "@/components/ui/password-field";
import { IMPORT_FIELDS, type CatalogCategory, type ImportField, type ImportMapping } from "@/lib/import/fields";
import { columnLabel, exampleText, FIELD_LABEL, IMPORT_TEXT } from "@/lib/import/text";
import type { SheetTable } from "@/lib/sheet/csv";
import { setColumn } from "@/lib/sheet/mapping";

export const EVERY_ROW = "every";
/** The id of the line that says what's missing, so a disabled Next can point at it. */
export const COLUMNS_PROBLEM_ID = "import-columns-problem";

/** The first thing still missing before Next, or null. */
export function columnsProblem(mapping: ImportMapping, everyRowId: string | null): string | null {
  if (mapping.name === null) return IMPORT_TEXT.needName;
  if (mapping.color === null) return IMPORT_TEXT.needColor;
  if (mapping.category === null && everyRowId === null) return IMPORT_TEXT.needCategory;
  return null;
}

type ImportColumnsProps = {
  table: SheetTable;
  mapping: ImportMapping;
  categories: CatalogCategory[];
  /** The chosen category for every row, or null when the Category field reads a column (or is skipped). */
  everyRowId: string | null;
  onChange: (mapping: ImportMapping, everyRowId: string | null) => void;
};

export function ImportColumns({ table, mapping, categories, everyRowId, onChange }: ImportColumnsProps) {
  const id = useId();
  const problem = columnsProblem(mapping, everyRowId);
  const sample = table.rows[0];

  function pick(field: ImportField, value: string) {
    if (field === "category" && value === EVERY_ROW) return onChange({ ...mapping, category: null }, everyRowId ?? categories[0]?.id ?? null);
    onChange(setColumn(mapping, field, value === "" ? null : Number(value)), field === "category" ? null : everyRowId);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-muted">Check which column is which. {table.rows.length.toLocaleString("en-US")} rows read.</p>
      {IMPORT_FIELDS.map((field) => {
        const value = mapping[field];
        const selected = field === "category" && everyRowId !== null ? EVERY_ROW : value === null ? "" : String(value);
        return (
          <div key={field} className="flex flex-col gap-1">
            <Label.Root htmlFor={`${id}-${field}`} className="text-sm text-ink">
              {FIELD_LABEL[field]}
            </Label.Root>
            <select id={`${id}-${field}`} value={selected} onChange={(event) => pick(field, event.target.value)} className={FIELD_CLASSES}>
              <option value="">{IMPORT_TEXT.skip}</option>
              {field === "category" && categories.length > 0 ? <option value={EVERY_ROW}>{IMPORT_TEXT.everyRow}</option> : null}
              {table.header.map((name, index) => (
                <option key={index} value={index}>
                  {columnLabel(name, index)}
                </option>
              ))}
            </select>
            {field === "category" && everyRowId !== null ? (
              <select aria-label={IMPORT_TEXT.everyRow} value={everyRowId} onChange={(event) => onChange(mapping, event.target.value)} className={FIELD_CLASSES}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : null}
            {value !== null && sample ? <p className="text-sm text-ink-muted">{exampleText(sample[value] || "(blank)")}</p> : null}
          </div>
        );
      })}
      <p id={COLUMNS_PROBLEM_ID} role="status" className={problem ? "text-sm text-danger" : "sr-only"}>
        {problem ?? ""}
      </p>
    </div>
  );
}
