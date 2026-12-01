"use client";

// The company catalog's scope for the shared product components (components/products/catalog-scope.tsx).

import {
  addCatalogCategory,
  forceDeleteCatalogPreview,
  forceRemoveCatalogProduct,
  removeCatalogCategory,
  removeCatalogProduct,
  saveCatalogCategory,
  saveCatalogProduct,
  uploadCatalogProductImage,
} from "@/app/(app)/company/catalog/edit-actions";
import { CatalogScopeProvider, type CatalogScope } from "@/components/products/catalog-scope";

const COMPANY_SCOPE: CatalogScope = {
  isCompany: true,
  base: "/company/catalog",
  imageQuery: "&company=1",
  actions: {
    saveProduct: saveCatalogProduct,
    uploadProductImage: uploadCatalogProductImage,
    removeProduct: removeCatalogProduct,
    addCategory: addCatalogCategory,
    saveCategory: saveCatalogCategory,
    removeCategory: removeCatalogCategory,
    forceDeletePreview: forceDeleteCatalogPreview,
    forceRemoveProduct: forceRemoveCatalogProduct,
  },
};

/** Wraps the shared product components so they write to, and read images from, the company's catalog. */
export function CompanyCatalogScope({ children }: { children: React.ReactNode }) {
  return <CatalogScopeProvider value={COMPANY_SCOPE}>{children}</CatalogScopeProvider>;
}
