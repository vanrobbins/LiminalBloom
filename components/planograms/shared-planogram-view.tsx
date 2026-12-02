// The public page's client part: the printable planogram (every face, each with its product key) with images fetched
// through the link's own route (/s/<token>/images/), never /api/images, and a Print button that is not on paper.

"use client";

import { Printer } from "lucide-react";

import { CatalogScopeProvider } from "@/components/products/catalog-scope";
import { Button } from "@/components/ui/button";
import type { SharedPlanogram } from "@/lib/share/shared-view";

import { PrintablePlanogram } from "./printable/printable-planogram";
import { PrintFooter } from "./printable/print-footer";

export function SharedPlanogramView({ token, view, timeZone, now }: { token: string; view: SharedPlanogram; timeZone: string; now: string }) {
  return (
    <CatalogScopeProvider value={{ isCompany: false, base: "/products", imageQuery: "", imageBase: `/s/${token}/images/` }}>
      <div data-print-hidden className="print:hidden">
        <Button onClick={() => window.print()}>
          <Printer aria-hidden="true" strokeWidth={1.75} className="size-5" />
          Print
        </Button>
      </div>
      <PrintablePlanogram
        storeName={view.storeName}
        zoneName={view.zoneName}
        scope={view.scope}
        source={{ kind: "published", version: view.version, publishedAt: view.publishedAt }}
        dueDate={null}
        adjustmentAt={view.adjustedAt}
        entries={view.entries}
        looks={view.looks}
        marks
        options={{ key: true }}
        timeZone={timeZone}
      />
      <PrintFooter now={now} timeZone={timeZone} />
    </CatalogScopeProvider>
  );
}
