// Delete a company-wide role (spec 0.7.1d, 4.5). The people who hold a copy are counted per store, read fresh when the
// dialog opens, and move to a role on the ladder (a built-in is each store's own row) in the same step; the write is
// pinned to the total shown. Nobody holds it: a plain confirm. `invalid` means people hold it and no target was chosen.

"use client";

import { Dialog as RadixDialog, Label } from "radix-ui";
import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";

import { deleteWideRoleAction, wideDeleteCountsAction } from "@/app/(app)/company/roles/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import type { RoleRow } from "@/lib/access/roles-view";
import type { WideDeleteCounts } from "@/lib/companies/wide-roles-delete";

import { NETWORK_TEXT, refusalText } from "./refusal-text";

type Props = {
  row: RoleRow;
  /** Ladder roles people may move to, with their labels; this role is left out here. */
  destinations: { id: string; name: string }[];
  onClose: (done: string | null) => void;
  onCloseAutoFocus: (event: Event) => void;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Mill Street · 1, 1 waiting invitation" */
const storeLine = (s: WideDeleteCounts["stores"][number]) => [`${s.name} · ${s.people}`, s.invitations > 0 ? plural(s.invitations, "waiting invitation", "waiting invitations") : ""].filter(Boolean).join(", ");

export function WideDeleteDialog({ row, destinations, onClose, onCloseAutoFocus }: Props) {
  const router = useRouter();
  const selectId = useId();
  const options = destinations.filter((d) => d.id !== row.id);
  const [counts, setCounts] = useState<WideDeleteCounts | null>(null);
  // The role just below this one, else the one just above.
  const at = destinations.findIndex((d) => d.id === row.id);
  const [moveTo, setMoveTo] = useState((destinations[at + 1] ?? destinations[at - 1])?.id ?? "");
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isStale, setIsStale] = useState(false);

  useEffect(() => {
    let live = true;
    wideDeleteCountsAction(row.id)
      .then((read) => {
        if (!live) return;
        if ("stores" in read) setCounts(read);
        else setNotice(refusalText(read, { role: row.name, action: "delete" }).message);
      })
      .catch(() => live && setNotice(NETWORK_TEXT));
    return () => {
      live = false;
    };
  }, [row.id, row.name]);

  const holders = counts?.stores.filter((s) => s.people + s.invitations > 0) ?? [];
  const held = counts ? counts.people + counts.invitations : 0;
  const holds = held > 0;

  async function confirm() {
    if (counts === null) return;
    setIsSaving(true);
    try {
      const result = await deleteWideRoleAction(row.id, holds ? moveTo : null, counts.total);
      if (result.status === "deleted") {
        const to = options.find((o) => o.id === moveTo)?.name;
        return onClose(holds ? `Moved ${plural(held, "person", "people")} to ${to} and deleted ${row.name}` : `Deleted ${row.name}`);
      }
      const { message, stale } = refusalText(result, { role: row.name, action: "delete" });
      setNotice(message);
      setIsStale(stale);
    } catch {
      setNotice(NETWORK_TEXT);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (isOpen) return;
        if (isStale) router.refresh();
        onClose(null);
      }}
      title={`Delete ${row.name}?`}
      description={holds ? "People hold this role in some stores. Move them to another role first; it happens in the same step." : "This can't be undone."}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {counts === null && !notice ? <p className="text-sm text-ink-muted">Counting who holds it…</p> : null}
      {holders.length > 0 ? (
        <ul className="list-disc pl-5 text-ink">
          {holders.map((s) => (
            <li key={s.id}>{storeLine(s)}</li>
          ))}
        </ul>
      ) : null}
      {holds ? (
        <div className="flex flex-col gap-1">
          <Label.Root htmlFor={selectId} className="text-sm text-ink">
            Move them to
          </Label.Root>
          <select id={selectId} value={moveTo} onChange={(event) => setMoveTo(event.target.value)} className={FIELD_CLASSES} disabled={isStale}>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-danger">
          {notice}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" onClick={confirm} loading={isSaving} loadingText="Deleting…" disabled={counts === null || isStale || (holds && moveTo === "")}>
          {holds ? `Move ${plural(held, "person", "people")} and delete` : "Delete role"}
        </Button>
        <RadixDialog.Close asChild>
          <Button variant="secondary" autoFocus>
            Cancel
          </Button>
        </RadixDialog.Close>
      </div>
    </Dialog>
  );
}
