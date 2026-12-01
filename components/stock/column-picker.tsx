// Step 3 of the weekly stock log: which column is which (spec §4.1 step 3). The guess is filled in; any field can be
// re-pointed or skipped. A column another field uses moves to this one (setColumn), so two fields never share one.

"use client";

import { Label } from "radix-ui";
import { useId } from "react";

import { FIELD_CLASSES } from "@/components/ui/password-field";
import type { ColumnMapping, StockField } from "@/lib/stock/columns";
import { setColumn, validateMapping } from "@/lib/stock/columns";
import type { StockTable } from "@/lib/stock/csv";
import { STOCK_TEXT } from "@/lib/stock/text";

const FIELDS: { field: StockField; label: string }[] = [
  { field: "product", label: STOCK_TEXT.fieldProduct },
  { field: "onHand", label: STOCK_TEXT.fieldOnHand },
  { field: "sold", label: STOCK_TEXT.fieldSold },
];

type ColumnPickerProps = { table: StockTable; mapping: ColumnMapping; onChange: (mapping: ColumnMapping) => void };

export function ColumnPicker({ table, mapping, onChange }: ColumnPickerProps) {
  const id = useId();
  const problem = validateMapping(mapping);
  const sample = table.rows[0];
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-muted">Check which column is which. {table.rows.length.toLocaleString("en-US")} rows read.</p>
      {FIELDS.map(({ field, label }) => {
        const value = mapping[field];
        return (
          <div key={field} className="flex flex-col gap-1">
            <Label.Root htmlFor={`${id}-${field}`} className="text-sm text-ink">
              {label}
            </Label.Root>
            <select id={`${id}-${field}`} value={value === null ? "" : String(value)} onChange={(event) => onChange(setColumn(mapping, field, event.target.value === "" ? null : Number(event.target.value)))} className={FIELD_CLASSES}>
              <option value="">{STOCK_TEXT.skipColumn}</option>
              {table.header.map((name, index) => (
                <option key={index} value={index}>
                  {name || `Column ${index + 1}`}
                </option>
              ))}
            </select>
            {value !== null && sample ? <p className="text-sm text-ink-muted">For example: {sample[value] || "(blank)"}</p> : null}
          </div>
        );
      })}
      {problem ? (
        <p role="status" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
