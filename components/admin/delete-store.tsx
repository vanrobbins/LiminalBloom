// Delete store on /admin/stores/[id] (0.8.10 spec §6): under Pause, with the typed name and a Reason; the admin is already stepped up.
// Done, the store is gone, so the page goes back to the list.

"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { deleteStoreAdminAction } from "@/app/admin/stores/actions";
import { DeleteStoreDialog } from "@/components/store/delete-store-dialog";
import { Button } from "@/components/ui/button";
import type { StoreDeletionCounts } from "@/db/schema/stores";
import { toast } from "@/lib/toast";

export function DeleteStoreSection({ storeId, storeName, counts, companyId }: { storeId: string; storeName: string; counts: StoreDeletionCounts; companyId: string | null }) {
  const router = useRouter();
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [asking, setAsking] = useState(false);

  return (
    <section aria-labelledby="delete-store" className="flex flex-col items-start gap-3">
      <h2 id="delete-store" className="text-lg font-semibold text-ink">
        Delete store
      </h2>
      <p className="text-sm text-ink-muted">Deletes the store for everyone, with its images and drafts. It can&apos;t be undone. Pause it instead to stop it for now.</p>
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
      {asking ? (
        <DeleteStoreDialog
          storeName={storeName}
          counts={counts}
          inCompany={companyId !== null}
          ask="reason"
          opener={opener}
          onClose={() => setAsking(false)}
          submit={({ typedName, reason }) => deleteStoreAdminAction(storeId, companyId, typedName, reason)}
          onDeleted={(name) => {
            toast({ tone: "success", title: `${name} was deleted.` });
            router.push("/admin/stores");
          }}
        />
      ) : null}
    </section>
  );
}
