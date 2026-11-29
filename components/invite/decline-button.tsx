// Decline, under Accept on the invitation page (0.7.2a spec 5.1). Opens the confirm;
// after a decline the card says so and offers nothing more (InviteActions hides Accept too,
// through `onDeclined`; on its own this button shows the status line itself).

"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import { useAnnouncement } from "@/components/ui/use-announcement";

import { DeclineConfirm } from "./decline-confirm";
import { DeclinedStatus, declinedText } from "./declined-status";

export function DeclineButton({ invitationId, placeName, onDeclined }: { invitationId: string; placeName: string; onDeclined?: () => void }) {
  const [open, setOpen] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [said, say] = useAnnouncement();

  return (
    <>
      {declined ? null : (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Decline
        </Button>
      )}
      {/* On its own the button shows the status; inside InviteActions (onDeclined) that owns it. */}
      {onDeclined ? null : <DeclinedStatus said={said} declined={declined} placeName={placeName} />}
      {open ? (
        <DeclineConfirm
          invitationId={invitationId}
          placeName={placeName}
          onClose={() => setOpen(false)}
          onDeclined={() => {
            setOpen(false);
            if (onDeclined) onDeclined();
            else {
              say(declinedText(placeName));
              setDeclined(true);
            }
          }}
        />
      ) : null}
    </>
  );
}
