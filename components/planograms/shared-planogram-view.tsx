// The public page's client part: the read-only preview with images fetched through the link's own route
// (/s/<token>/images/), never /api/images. P6 swaps in the printable component and the Print button.

"use client";

import { CatalogScopeProvider } from "@/components/products/catalog-scope";
import type { SharedPlanogram } from "@/lib/share/shared-view";

import { PlanogramPreview } from "./planogram-preview";

export function SharedPlanogramView({ token, view }: { token: string; view: SharedPlanogram }) {
  return (
    <CatalogScopeProvider value={{ isCompany: false, base: "/products", imageQuery: "", imageBase: `/s/${token}/images/` }}>
      <PlanogramPreview scope={view.scope} entries={view.entries} looks={view.looks} />
    </CatalogScopeProvider>
  );
}
