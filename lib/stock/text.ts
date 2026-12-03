// On-screen words for the weekly stock log (spec §4.1, §5.1b). Pure strings, no JSX,
// so the upload sheet (S5b) and the tests read the same text.

import { MAX_DATA_ROWS, MAX_FILE_MB } from "./limits";

export const STOCK_TEXT = {
  fileTooBig: `That file is over ${MAX_FILE_MB} MB. Export just the columns you need and try again.`,
  tooManyRows: `That file has more than ${MAX_DATA_ROWS.toLocaleString("en-US")} rows. Split it and upload it in parts.`,
  noRows: "That file has no rows to read. The first row should be the column names.",
  unreadable: "Couldn't read that file. Upload a .csv or .xlsx export.",
  wrongType: "Upload a .csv or .xlsx file.",
  needProduct: "Pick the column that holds the style number or name.",
  needQuantity: "Pick the On hand column, the Sold column, or both.",
  fieldProduct: "Style or name",
  fieldOnHand: "On hand",
  fieldSold: "Sold",
  skipColumn: "Skip",
} as const;

export function pluralize(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

export type LogTotals = { products: number; onHand: number; sold: number; hasOnHand: boolean; hasSold: boolean; skipped: number };

/** "112 products · 1,204 on hand · 318 sold · 6 rows skipped" (a part with nothing to say is left out). */
export function totalsText(t: LogTotals): string {
  const parts = [pluralize(t.products, "product")];
  if (t.hasOnHand) parts.push(`${t.onHand.toLocaleString("en-US")} on hand`);
  if (t.hasSold) parts.push(`${t.sold.toLocaleString("en-US")} sold`);
  if (t.skipped > 0) parts.push(`${pluralize(t.skipped, "row")} skipped`);
  return parts.join(" · ");
}

/** "Replaces the log Jo sent Tue" (the weekday in the store's time zone). */
export function replacesText(sentBy: string | null, sentAt: Date, zone: string): string {
  const day = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: zone }).format(sentAt);
  return `Replaces the log ${sentBy?.trim() || "someone"} sent ${day}`;
}

// Skip reasons (spec §4.1 step 4, §12.4).
export const skipNoStyle = (value: string) => `No product with style ${value}`;
export const skipNotCarried = (value: string) => `Not carried here: ${value}`;
export const skipTwoNamed = (name: string) => `Two products named ${name}`;
export const skipHasSizes = (name: string) => `${name} has sizes; use the size SKU`;
export const skipBadOnHand = "On hand isn't a whole number 0–99999";
export const skipBadSold = "Sold isn't a whole number 0–99999";
export const skipNoProduct = "No style or name on this row";
export const skipNoNumbers = "No on hand or sold number on this row";
export const skipTwoStyles = (value: string) => `Two products with style ${value}`;
