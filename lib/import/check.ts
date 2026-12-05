// Checking the rows of an import file (0.8.6 spec §4.3). Pure: runs in the browser for the preview and
// again on the server, on the cells the browser sends and a fresh read of the catalog. Cells are
// text; nothing in them is evaluated.

import { fieldErrors, importRowInput } from "@/lib/products/schemas";

import type { CatalogCategory } from "./fields";
import { MAX_NEW_CATEGORIES } from "./limits";
import { alreadyNamed, alreadyStyle, sameNameAsRow, sameStyleAsRow, IMPORT_TEXT } from "./text";

/** One data row as mapped cell text. `row` is the spreadsheet's own row number (header = row 1). */
export type ImportCells = { row: number; name: string; styleNumber: string; brand: string; category: string; color: string; price: string };

/** What the catalog already holds, lower-cased: style numbers, and trimmed `name|color` of every product. */
export type ImportExisting = { styles: string[]; nameColors: string[] };

export type ReadyRow = {
  row: number;
  name: string;
  styleNumber: string | null;
  brand: string | null;
  color: string;
  priceCents: number | null;
  category: { id: string } | { newName: string };
};
export type SkippedRow = { row: number; name: string; reason: string };
export type CheckResult = { ready: ReadyRow[]; skipped: SkippedRow[]; newCategories: string[] };

const nameColorKey = (name: string, color: string) => `${name.trim().toLowerCase()}|${color.trim().toLowerCase()}`;

/** The catalog's products as the keys a check compares against. */
export function existingOf(products: { styleNumber: string | null; name: string; color: string }[]): ImportExisting {
  return {
    styles: products.flatMap((p) => (p.styleNumber ? [p.styleNumber.trim().toLowerCase()] : [])),
    nameColors: products.map((p) => nameColorKey(p.name, p.color)),
  };
}

/** Every row Ready or Skipped with its reason; the first reason that applies wins, and the first row wins within a file. */
export function checkRows(rows: ImportCells[], categories: CatalogCategory[], existing: ImportExisting): CheckResult {
  const byName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const styles = new Set(existing.styles);
  const nameColors = new Set(existing.nameColors);
  const seenStyles = new Map<string, number>();
  const seenNames = new Map<string, number>();
  const created = new Map<string, string>();
  const result: CheckResult = { ready: [], skipped: [], newCategories: [] };

  for (const cells of rows) {
    const skip = (reason: string) => result.skipped.push({ row: cells.row, name: cells.name.trim(), reason });
    const parsed = importRowInput.safeParse({
      name: cells.name, styleNumber: cells.styleNumber, brand: cells.brand, category: cells.category, color: cells.color, price: cells.price,
    });
    if (!parsed.success) {
      // Zod lists issues in field order; the first one is the row's reason.
      skip(parsed.error.issues[0]?.message ?? Object.values(fieldErrors(parsed.error))[0]);
      continue;
    }
    const row = parsed.data;
    const style = row.styleNumber?.toLowerCase() ?? null;
    const key = nameColorKey(row.name, row.color);
    if (style !== null ? styles.has(style) : nameColors.has(key)) {
      skip(style !== null ? alreadyStyle(row.styleNumber as string) : alreadyNamed(row.name, row.color));
      continue;
    }
    const earlier = style !== null ? seenStyles.get(style) : seenNames.get(key);
    if (earlier !== undefined) {
      skip(style !== null ? sameStyleAsRow(earlier) : sameNameAsRow(earlier));
      continue;
    }
    const wanted = row.category.toLowerCase();
    const id = byName.get(wanted);
    if (id === undefined && !created.has(wanted) && created.size >= MAX_NEW_CATEGORIES) {
      skip(IMPORT_TEXT.tooManyCategories);
      continue;
    }
    if (id === undefined && !created.has(wanted)) {
      created.set(wanted, row.category);
      result.newCategories.push(row.category);
    }
    if (style !== null) seenStyles.set(style, cells.row);
    else seenNames.set(key, cells.row);
    result.ready.push({
      row: cells.row, name: row.name, styleNumber: row.styleNumber, brand: row.brand, color: row.color, priceCents: row.priceCents,
      category: id !== undefined ? { id } : { newName: created.get(wanted) as string },
    });
  }
  return result;
}
