// On-screen words for the product import (0.8.6 spec §2, §4). Pure strings, no JSX, so the
// screens and the tests read the same text. Never "mapping", "parse", "duplicate", "SKU", "upsert".

import type { ImportField } from "./fields";
import { MAX_IMPORT_MB, MAX_IMPORT_ROWS, MAX_NEW_CATEGORIES } from "./limits";

export const IMPORT_TEXT = {
  title: "Import products",
  steps: ["The file", "Columns", "Check and import"],
  fileTooBig: `That file is over ${MAX_IMPORT_MB} MB. Export just the columns you need and try again.`,
  tooManyRows: `That file has more than ${MAX_IMPORT_ROWS.toLocaleString("en-US")} rows. Split it and import it in parts.`,
  noRows: "That file has no rows to read. The first row should be the column names.",
  unreadable: "Couldn't read that file. Upload a .csv or .xlsx export.",
  wrongType: "Upload a .csv or .xlsx file.",
  needName: "Pick the column that holds the product name.",
  needColor: "Pick the column that holds the color.",
  needCategory: "Pick the category column, or one category for every row.",
  skip: "Skip",
  everyRow: "One category for every row",
  ready: "Ready",
  skipped: "Skipped",
  newCategory: "New category",
  noName: "(no name)",
  nothingToImport: "Nothing to import. Fix the rows in your file and upload it again.",
  enterCategory: "Enter a category.",
  tooManyCategories: `Too many new categories in one file (${MAX_NEW_CATEGORIES} at most). Add them first in Categories.`,
} as const;

export const FIELD_LABEL: Record<ImportField, string> = {
  name: "Name",
  styleNumber: "Style number",
  brand: "Brand",
  category: "Category",
  color: "Color",
  price: "Price",
};

/** The words for the shared sheet reader. */
export const IMPORT_SHEET_TEXT = {
  fileTooBig: IMPORT_TEXT.fileTooBig,
  tooManyRows: IMPORT_TEXT.tooManyRows,
  noRows: IMPORT_TEXT.noRows,
  unreadable: IMPORT_TEXT.unreadable,
  wrongType: IMPORT_TEXT.wrongType,
};

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export const rowLabel = (row: number) => `Row ${row}`;
export const exampleText = (value: string) => `For example: ${value}`;
export const columnLabel = (header: string, index: number) => (header.trim() === "" ? `Column ${index + 1}` : header);
export const importButton = (n: number) => `Import ${count(n, "product")}`;
export const importingText = (n: number) => `Importing ${count(n, "product")}…`;
export const importedText = (n: number) => `Imported ${count(n, "product")}.`;
export const notImportedText = (n: number) => `Not imported (${n.toLocaleString("en-US")})`;
export const readingText = (fileName: string) => `Reading ${fileName}…`;

// Skip reasons (spec §2).
export const alreadyInCatalog = "Already in the catalog";
export const alreadyStyle = (style: string) => `Already in the catalog (style ${style})`;
export const alreadyNamed = (name: string, color: string) => `Already in the catalog (${name} · ${color})`;
export const sameStyleAsRow = (row: number) => `Same style number as row ${row}`;
export const sameNameAsRow = (row: number) => `Same name and color as row ${row}`;

/** "184 ready · 12 skipped · 3 new categories: Hats, Bags, Scarves" (a part with nothing to say is left out). */
export function summaryText(ready: number, skipped: number, newCategories: string[]): string {
  const parts = [`${ready.toLocaleString("en-US")} ready`, `${skipped.toLocaleString("en-US")} skipped`];
  if (newCategories.length > 0) parts.push(`${count(newCategories.length, "new category", "new categories")}: ${newCategories.join(", ")}`);
  return parts.join(" · ");
}
