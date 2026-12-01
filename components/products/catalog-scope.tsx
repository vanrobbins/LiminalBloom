// Which catalog the product forms, dialogs and images work on (0.7.3 spec §4.2). A store's screens write through the
// store's actions; /company/catalog wraps the same components in a provider that names the company's actions and
// paths (components/catalog/company-scope.ts), so nothing is copied. Outside a provider the store's scope applies and
// the store's actions are used, so the store screens need no change. The override types are the store actions' own:
// a company action has to reply the same way.

"use client";

import { createContext, useContext } from "react";

import type { addCategory, removeProduct, saveProduct } from "@/app/(app)/products/actions";
import type { removeCategory, saveCategory } from "@/app/(app)/products/categories/actions";
import type { forceDeletePreview, forceRemoveProduct } from "@/app/(app)/products/catalog-delete-actions";
import type { uploadProductImage } from "@/app/(app)/products/image-actions";

export type CatalogScope = {
  /** The company's catalog screens: no store status field, images served for the company. */
  isCompany: boolean;
  /** Where Add, Edit and a finished delete go back to. */
  base: string;
  /** Appended to a product image's URL so the route resolves it through the company guard. */
  imageQuery: string;
  /** Each, when set, replaces the store action of the same name. */
  actions?: {
    saveProduct: typeof saveProduct;
    uploadProductImage: typeof uploadProductImage;
    removeProduct: typeof removeProduct;
    addCategory: typeof addCategory;
    saveCategory: typeof saveCategory;
    removeCategory: typeof removeCategory;
    forceDeletePreview: typeof forceDeletePreview;
    forceRemoveProduct: typeof forceRemoveProduct;
  };
};

const Scope = createContext<CatalogScope>({ isCompany: false, base: "/products", imageQuery: "" });

export const CatalogScopeProvider = Scope.Provider;
export const useCatalogScope = () => useContext(Scope);
