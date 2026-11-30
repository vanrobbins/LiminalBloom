// /company's Catalog (0.7.3 spec §4.2): the way to /company/catalog, "Edit catalog" with company.catalog and "View
// catalog" without it. Like Roles, it needs a store for the app shell's page, so a company person with none has no link.

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function CatalogSection({ canEdit, hasStore }: { canEdit: boolean; hasStore: boolean }) {
  return (
    <Card compact role="region" aria-labelledby="company-catalog-heading">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="company-catalog-heading" className="text-lg font-semibold text-ink">
            Catalog
          </h2>
          <p className="text-ink-muted">The products every store of the company shares, and which stores carry them.</p>
        </div>
        {hasStore ? (
          <Button asChild variant="secondary">
            <Link href="/company/catalog">{canEdit ? "Edit catalog" : "View catalog"}</Link>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
