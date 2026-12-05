// The small confirm before declining an invitation (0.7.2a spec 5.1), shared by the
// invitation page and the in-app lists. Decline is quiet to undo: the inviter can
// invite again, which the words say.

"use client";

import { useState } from "react";

import { declineInvitationAction } from "@/app/invite/[id]/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/lib/toast";

import { unusableText } from "./invite-text";

type DeclineConfirmProps = {
  invitationId: string;
  placeName: string;
  onClose: () => void;
  /** Called once the server has recorded the decline. */
  onDeclined: () => void;
};

export function DeclineConfirm({ invitationId, placeName, onClose, onDeclined }: DeclineConfirmProps) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function decline() {
    setBusy(true);
    setNotice(null);
    try {
      const result = await declineInvitationAction(invitationId);
      if (result.status === "declined") return onDeclined();
      if (result.status === "unconfirmed") setNotice("Confirm your email first. Open the link we sent you, then try again.");
      else setNotice(result.status === "signed-out" ? "You're signed out. Sign in again, then open the invitation link." : unusableText(result.status === "invalid" ? "missing" : result.status, placeName));
    } catch {
      toast({ tone: "error", title: "Couldn't decline", description: "Check the connection and try again." });
    }
    setBusy(false);
  }

  return (
    <Dialog open onOpenChange={(isOpen) => (isOpen ? undefined : onClose())} title={`Decline the invitation to ${placeName}?`} description="They can invite you again.">
      {notice ? (
        <p role="alert" className="text-sm text-danger">
          {notice}
        </p>
      ) : null}
      <DialogFooter>
        <Button variant="secondary" autoFocus onClick={onClose} disabled={busy}>
          Keep
        </Button>
        <Button variant="danger" onClick={decline} loading={busy} loadingText="Declining…">
          Decline
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
