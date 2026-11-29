// Decline, under Accept on the invitation page (0.7.2a spec 5.1). Opens the confirm;
// after a decline the card says so and offers nothing more (InviteActions hides Accept too,
// through `onDeclined`; on its own this button shows the status line itself).

"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import { DeclineConfirm } from "./decline-confirm";

export function DeclineButton({ invitationId, placeName, onDeclined }: { invitationId: string; placeName: string; onDeclined?: () => void }) {
  const [open, setOpen] = useState(false);
  const [declined, setDeclined] = useState(false);

  if (declined) {
    return (
      <p role="status" className="text-ink">
        You declined. {placeName} can invite you again.
      </p>
    );
  }
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Decline
      </Button>
      {open ? (
        <DeclineConfirm
          invitationId={invitationId}
          placeName={placeName}
          onClose={() => setOpen(false)}
          onDeclined={() => {
            setOpen(false);
            if (onDeclined) onDeclined();
            else setDeclined(true);
          }}
        />
      ) : null}
    </>
  );
}
