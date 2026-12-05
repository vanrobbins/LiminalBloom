// The owner's Share button and sheet: an email, Can edit / Can view, and the people it is shared with (role picker,
// "Waiting" while no confirmed account has the address, Remove after a confirmation).

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { BottomSheet } from "@liminal-bloom/ui/bottom-sheet";
import { Button } from "@liminal-bloom/ui/button";
import { SegmentedControl } from "@liminal-bloom/ui/segmented-control";

import { changeShareRole, removeScheduleShare, shareSchedule, type ShareResult } from "@/app/s/[id]/share-actions";

import { ShareRow, type ShareRowData } from "./share-row";

export type { ShareRowData };
const ROLES = [
  { value: "editor", label: "Can edit" },
  { value: "viewer", label: "Can view" },
] as const;

export function ShareSheet({ planId, name, shares }: { planId: string; name: string; shares: ShareRowData[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "viewer">("viewer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(call: () => Promise<ShareResult>, done?: () => void) {
    setBusy(true);
    setError(null);
    try {
      const reply = await call();
      if (reply.ok) {
        done?.();
        router.refresh();
      } else setError(reply.error);
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} aria-label={`Share ${name}`}>
        Share
      </Button>
      <BottomSheet open={open} onOpenChange={(next) => (busy ? null : setOpen(next))} title={`Share ${name}`}>
        <div className="flex flex-col gap-4">
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run(() => shareSchedule(planId, { email, role }), () => setEmail(""));
            }}
          >
            <label className="flex flex-col gap-1 text-sm text-ink">
              Email address
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="off"
                aria-label="Email address to share with"
                className="min-h-11 rounded-lg border border-line-strong bg-surface px-3 text-base text-ink"
              />
            </label>
            <SegmentedControl label="What they can do" options={ROLES} value={role} onChange={setRole} />
            <Button type="submit" loading={busy} loadingText="Sharing…" disabled={email.trim() === ""}>
              Share
            </Button>
          </form>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          {shares.length > 0 ? (
            <ul aria-label="People with access" className="flex flex-col gap-2">
              {shares.map((share) => (
                <ShareRow
                  key={share.email}
                  share={share}
                  busy={busy}
                  onRole={(next) => void run(() => changeShareRole(planId, { email: share.email, role: next }))}
                  onRemove={() => run(() => removeScheduleShare(planId, { email: share.email }))}
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">Not shared with anyone yet.</p>
          )}
        </div>
      </BottomSheet>
    </>
  );
}
