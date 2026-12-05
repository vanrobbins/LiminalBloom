// One person a schedule is shared with: the address, a role picker, "Waiting" until a confirmed account has the address,
// and Remove (after a confirmation).

"use client";

import { useState } from "react";

import { Button } from "@liminal-bloom/ui/button";
import { Dialog, DialogFooter } from "@liminal-bloom/ui/dialog";

export type ShareRowData = { email: string; role: "editor" | "viewer"; attached: boolean };

type Props = { share: ShareRowData; busy: boolean; onRole: (role: "editor" | "viewer") => void; onRemove: () => Promise<void> };

export function ShareRow({ share, busy, onRole, onRemove }: Props) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="flex flex-col gap-1 rounded-lg border border-line p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm text-ink">{share.email}</span>
        <select
          value={share.role}
          disabled={busy}
          aria-label={`Role for ${share.email}`}
          onChange={(event) => onRole(event.target.value as "editor" | "viewer")}
          className="min-h-11 rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink"
        >
          <option value="editor">Can edit</option>
          <option value="viewer">Can view</option>
        </select>
        <Button variant="secondary" disabled={busy} aria-label={`Remove ${share.email}`} onClick={() => setConfirming(true)}>
          Remove
        </Button>
      </div>
      {share.attached ? null : <p className="text-xs text-ink-muted">Waiting: no confirmed account has this address yet.</p>}
      <Dialog open={confirming} onOpenChange={setConfirming} title={`Remove ${share.email}?`} description="They lose access to this schedule.">
        <DialogFooter>
          <Button variant="secondary" autoFocus onClick={() => setConfirming(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            loadingText="Removing…"
            onClick={async () => {
              await onRemove();
              setConfirming(false);
            }}
          >
            Remove
          </Button>
        </DialogFooter>
      </Dialog>
    </li>
  );
}
