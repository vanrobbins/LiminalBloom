// The foot of /store for a standalone store's Store Manager (0.8.10 spec §2, §6): the link to ask for a company, and Delete store behind its dialog. Nobody else is sent the
// card (the page decides); the action checks the top role again.

"use client";

import { Building2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { deleteStoreAction } from "@/app/(app)/store/delete-action";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { StoreDeletionCounts } from "@/db/schema/stores";
import { toast } from "@/lib/toast";

import { DeleteStoreDialog } from "./delete-store-dialog";

export function DeleteStoreCard({ storeId, storeName, counts }: { storeId: string; storeName: string; counts: StoreDeletionCounts }) {
  const router = useRouter();
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [asking, setAsking] = useState(false);

  return (
    <Card compact className="mb-6" role="region" aria-labelledby="delete-store-heading">
      <h2 id="delete-store-heading" className="mb-3 text-lg font-semibold text-ink">
        Delete store
      </h2>
      <Link
        href={`/request-company?store=${encodeURIComponent(storeId)}`}
        className="mb-3 inline-flex min-h-11 items-center gap-2 text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <Building2 aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
        Make this store a company
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-ink-muted">Only the Store Manager sees this.</p>
        <Button
          variant="quiet-danger"
          onClick={(event) => {
            setOpener(event.currentTarget);
            setAsking(true);
          }}
        >
          <Trash2 aria-hidden="true" strokeWidth={1.75} className="size-4" />
          Delete store
        </Button>
      </div>
      {asking ? (
        <DeleteStoreDialog
          storeName={storeName}
          counts={counts}
          inCompany={false}
          ask="password"
          opener={opener}
          onClose={() => setAsking(false)}
          submit={({ typedName, password }) => deleteStoreAction(typedName, password)}
          onDeleted={(name) => {
            toast({ tone: "success", title: `${name} was deleted.` });
            // The next store opens, or "Make your first store" when this was the last.
            router.push("/home");
            router.refresh();
          }}
        />
      ) : null}
    </Card>
  );
}
