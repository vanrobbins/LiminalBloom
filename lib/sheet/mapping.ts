// Small helpers for guessing and re-pointing columns, shared by the stock log and the import.

/** Column index per field, null = skipped. */
export type Mapping<F extends string> = Record<F, number | null>;

/** Header text as compared: trimmed, lower case, single spaces. */
export function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function isCount(value: string): boolean {
  return /^\d+(\.0+)?$/.test(value.replace(/,/g, ""));
}

/** True when every non-blank sample in the column is a whole number (and there is at least one). */
export function looksNumeric(samples: string[][], col: number): boolean {
  const values = sampleColumn(samples, col);
  return values.length > 0 && values.every(isCount);
}

/** The non-blank cells of one column. */
export function sampleColumn(samples: string[][], col: number): string[] {
  return samples.map((r) => r[col] ?? "").filter((v) => v !== "");
}

/** Re-points one field; a column used by another field moves to this one (the other becomes skipped). */
export function setColumn<F extends string>(mapping: Mapping<F>, field: F, column: number | null): Mapping<F> {
  const next: Mapping<F> = { ...mapping };
  next[field] = column;
  if (column !== null) for (const other of Object.keys(mapping) as F[]) if (other !== field && next[other] === column) next[other] = null;
  return next;
}
