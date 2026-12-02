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
import type { addSizesAction, deleteSizeAction, renameSizeAction, reorderSizesAction, setSizeSkuAction } from "@/app/(app)/products/size-actions";
import type { addColorwayAction, addToStyleAction, colorwayPrefillAction, createStyleAction, removeFromStyleAction } from "@/app/(app)/products/style-actions";

/** The style, colorway and size writes (0.7.4); /company/catalog names its own, which reply the same way. */
export type StyleActions = {
  createStyle: typeof createStyleAction;
  addToStyle: typeof addToStyleAction;
  removeFromStyle: typeof removeFromStyleAction;
  colorwayPrefill: typeof colorwayPrefillAction;
  addColorway: typeof addColorwayAction;
  addSizes: typeof addSizesAction;
  renameSize: typeof renameSizeAction;
  setSizeSku: typeof setSizeSkuAction;
  reorderSizes: typeof reorderSizesAction;
  deleteSize: typeof deleteSizeAction;
};

export type CatalogScope = {
  /** The company's catalog screens: no store status field, images served for the company. */
  isCompany: boolean;
  /** Where Add, Edit and a finished delete go back to. */
  base: string;
  /** Appended to a product image's URL so the route resolves it through the company guard. */
  imageQuery: string;
  /** Where images are fetched from; `/api/images/` when unset. The public share page names its own (0.7.6). */
  imageBase?: string;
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
  styleActions?: StyleActions;
};

const Scope = createContext<CatalogScope>({ isCompany: false, base: "/products", imageQuery: "" });

export const CatalogScopeProvider = Scope.Provider;
export const useCatalogScope = () => useContext(Scope);
