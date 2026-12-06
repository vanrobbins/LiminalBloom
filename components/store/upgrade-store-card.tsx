// "Make this store a company" (0.8.10 spec §2, §6): its own small card on /store for a standalone store's Store Manager, apart from
// Delete store so the way to grow a store is not read as part of ending it. Sent only to the top role (the page decides).

import { Building2 } from "lucide-react";
import Link from "next/link";

import { Card } from "@/components/ui/card";

export function UpgradeStoreCard({ storeId }: { storeId: string }) {
  return (
    <Card compact className="mt-6" role="region" aria-label="Make this store a company">
      <Link
        href={`/request-company?store=${encodeURIComponent(storeId)}`}
        className="inline-flex min-h-11 items-center gap-2 text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <Building2 aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
        Make this store a company
      </Link>
    </Card>
  );
}
