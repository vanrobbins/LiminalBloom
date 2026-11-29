// Accept and Decline together on the invitation page (0.7.2a spec 5.1). One owner for the
// "declined" state, so once the person declines, Accept goes too and only the status line stays.

"use client";

import { useState } from "react";

import { AcceptButton } from "./accept-button";
import { useAnnouncement } from "@/components/ui/use-announcement";

import { DeclineButton } from "./decline-button";
import { DeclinedStatus, declinedText } from "./declined-status";

export function InviteActions({ invitationId, placeName }: { invitationId: string; placeName: string }) {
  const [declined, setDeclined] = useState(false);
  const [said, say] = useAnnouncement();
  return (
    <>
      {declined ? null : (
        <>
          <AcceptButton invitationId={invitationId} storeName={placeName} />
          <DeclineButton
            invitationId={invitationId}
            placeName={placeName}
            onDeclined={() => {
              say(declinedText(placeName));
              setDeclined(true);
            }}
          />
        </>
      )}
      <DeclinedStatus said={said} declined={declined} placeName={placeName} />
    </>
  );
}
