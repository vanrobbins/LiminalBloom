// "Show invitations in my account" (0.7.2a spec 5.3). Saves as you flip it (R3): the
// page reloads after, so the list above follows. Only a lost connection is a toast (R2).

"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { PanelSaveLine } from "@/components/planograms/panel-save-line";
import type { DraftStatus } from "@/components/planograms/use-planogram-draft";
import { toast } from "@/lib/toast";

import { setInAppInvitationsAction } from "./invitations-actions";

export function InvitationsSwitch({ initiallyOn }: { initiallyOn: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initiallyOn);
  const [status, setStatus] = useState<DraftStatus>({ kind: "idle" });
  const [reloading, reload] = useTransition();
  const helpId = useId();
  // One save at a time: a second flip while the first is out could be answered first and leave the switch wrong.
  const saving = status.kind === "saving";

  async function flip(next: boolean) {
    setOn(next);
    setStatus({ kind: "saving" });
    try {
      const reply = await setInAppInvitationsAction(next);
      if (reply.status !== "saved") {
        setOn(!next);
        setStatus({ kind: "refused", message: "Couldn't save" });
        return;
      }
      setStatus({ kind: "saved" });
      reload(() => router.refresh());
    } catch {
      setOn(!next);
      setStatus({ kind: "idle" });
      toast({ tone: "error", title: "Couldn't save", description: "Check the connection and try again." });
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <label className="relative flex min-h-11 items-center gap-3 text-ink">
        <input type="checkbox" role="switch" checked={on} disabled={reloading || saving} aria-describedby={helpId} onChange={(e) => flip(e.target.checked)} className="peer absolute inset-0 h-11 w-full cursor-pointer opacity-0" />
        <span aria-hidden="true" className={`flex h-6 w-10 shrink-0 items-center rounded-full border border-line-strong px-0.5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${on ? "justify-end bg-brand" : "bg-raised"}`}>
          <span className={`size-5 rounded-full ${on ? "bg-on-brand" : "bg-ink-muted"}`} />
        </span>
        Show invitations in my account
      </label>
      <p id={helpId} className="text-sm text-ink-muted">Off: invitations reach you only by a link someone sends you.</p>
      <PanelSaveLine status={status} />
    </div>
  );
}
