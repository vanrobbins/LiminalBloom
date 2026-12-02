// The product library's reads (spec §7), each in one store-scoped batch. Products
// are read through store_products (the ones this store carries, with its own status);
// the explicit store filters keep the queries right on their own, and row-level
// security hides other stores and other catalogs even if one were missing.

// Split in two (0.7.9): the search reads in search-rows.ts, the detail and list reads in product-detail.ts.
// Re-exported here so no caller changes.

export {
  SEARCH_LIMIT,
  WORD_SIMILARITY_THRESHOLD,
  definitionConditions,
  imageKeyOf,
  isTextQuery,
  normalizeQuery,
  placeCondition,
  search,
  searchProducts,
  type ProductRow,
  type SearchPage,
  type SearchResult,
} from "./search-rows";
export { categoryColumns, listBrands, listCategories, listColors, productDetail, productImagePath, type CategoryRow, type ProductDetail } from "./product-detail";
