// The store's own style, colorway and size writes: what the product form uses outside /company/catalog (whose scope names its own).

import { addSizesAction, deleteSizeAction, renameSizeAction, reorderSizesAction, setSizeSkuAction } from "@/app/(app)/products/size-actions";
import { addColorwayAction, addToStyleAction, colorwayPrefillAction, createStyleAction, removeFromStyleAction } from "@/app/(app)/products/style-actions";

import type { StyleActions } from "./catalog-scope";

export const STORE_STYLE_ACTIONS: StyleActions = {
  createStyle: createStyleAction,
  addToStyle: addToStyleAction,
  removeFromStyle: removeFromStyleAction,
  colorwayPrefill: colorwayPrefillAction,
  addColorway: addColorwayAction,
  addSizes: addSizesAction,
  renameSize: renameSizeAction,
  setSizeSku: setSizeSkuAction,
  reorderSizes: reorderSizesAction,
  deleteSize: deleteSizeAction,
};
