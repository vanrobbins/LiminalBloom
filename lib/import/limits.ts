// Caps for one product import file (0.8.6 spec §11 Q3). The browser enforces them for the
// person; the server enforces them again on the payload.

export const MAX_IMPORT_MB = 2;
export const MAX_IMPORT_BYTES = MAX_IMPORT_MB * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;
export const MAX_NEW_CATEGORIES = 30;
/** Rows a preview list shows before "Show more". */
export const PREVIEW_PAGE = 50;
/** The longest cell the server takes. */
export const MAX_CELL_CHARS = 200;
/** Most products one catalog holds; an import that would go past it is refused whole (0.8.11 security check C1). */
export const MAX_CATALOG_PRODUCTS = 10_000;
