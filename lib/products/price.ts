// A product's retail price (0.7.7 spec §4.1): typed as dollars, kept as whole US cents. Pure, so the form and
// the server's schema parse the same way. Parsed by string, never float math: 0.29 * 100 is 28.999999999999996.

export const PRICE_FORMAT_MESSAGE = "Enter a price like 48 or 48.50.";
export const PRICE_CAP_MESSAGE = "Keep the price under $100,000.";
/** $99,999.99: the database check allows one cent less than 10,000,000 (db/schema/products.ts). */
export const MAX_PRICE_CENTS = 9_999_999;

export type PriceParse = { ok: true; cents: number | null } | { ok: false; message: string };

const PLAIN = /^(\d+)(?:\.(\d{1,2}))?$/;
const GROUPED = /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d{1,2})?$/;

/** "48", "48.5", "$1,299.00" become cents; blank becomes null (no price); 0, letters, 3 decimals and the over-cap are refused with a message for the field. */
export function parsePrice(raw: string | null | undefined): PriceParse {
  let text = (raw ?? "").trim();
  if (text.startsWith("$")) text = text.slice(1).trim();
  if (text === "") return { ok: true, cents: null };
  if (GROUPED.test(text)) text = text.replaceAll(",", "");
  const match = PLAIN.exec(text);
  if (!match) return { ok: false, message: PRICE_FORMAT_MESSAGE };
  const [, dollars, fraction = ""] = match;
  // Seven digits is already over the cap; cut here so a long number never loses precision.
  if (dollars.replace(/^0+(?=\d)/, "").length > 5) return { ok: false, message: PRICE_CAP_MESSAGE };
  const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents === 0) return { ok: false, message: PRICE_FORMAT_MESSAGE };
  return cents > MAX_PRICE_CENTS ? { ok: false, message: PRICE_CAP_MESSAGE } : { ok: true, cents };
}

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** 129900 becomes "$1,299.00". */
export const formatPrice = (cents: number): string => money.format(cents / 100);

/** The text a price field starts with: "48.50", no "$" or commas; empty when there is no price. */
export const priceInputText = (cents: number | null | undefined): string => (cents == null ? "" : (cents / 100).toFixed(2));
