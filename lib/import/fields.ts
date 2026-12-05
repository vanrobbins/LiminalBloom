// The fields a product import fills and the choices a person makes about the file's columns.

import type { Mapping } from "@/lib/sheet/mapping";

export const IMPORT_FIELDS = ["name", "styleNumber", "brand", "category", "color", "price"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
/** Column index per field, null = skipped. */
export type ImportMapping = Mapping<ImportField>;

export const NO_MAPPING: ImportMapping = { name: null, styleNumber: null, brand: null, category: null, color: null, price: null };

/** The catalog's categories as the browser and the server read them. */
export type CatalogCategory = { id: string; name: string };
