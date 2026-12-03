// The stores page's name search (`?q=`): trimmed, capped, and made safe to sit inside an ILIKE pattern.

export const MAX_STORE_QUERY = 100;

type Raw = Record<string, string | string[] | undefined>;

/** The search text from the URL: the first `q`, trimmed, at most 100 characters; "" when there is none. */
export function storeQuery(raw: Raw): string {
  const v = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  return (v ?? "").trim().slice(0, MAX_STORE_QUERY);
}

/** `%`, `_` and `\` mean themselves, not "anything". */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export const STORES_PER_PAGE = 50;

/** The page number from the URL (`?page=`): the first value, a whole number of 1 or more; 1 when missing or not a number. */
export function storePage(raw: Raw): number {
  const v = Array.isArray(raw.page) ? raw.page[0] : raw.page;
  const n = /^\d{1,6}$/.test(v ?? "") ? Number(v) : 1;
  return Math.max(1, n);
}

/** Where a page starts: `page` is held between 1 and the last page, so a page past the end shows the last one. */
export function pageBounds(total: number, requested: number, size = STORES_PER_PAGE) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, Math.trunc(requested) || 1), pages);
  return { page, pages, offset: (page - 1) * size };
}
