// Accept and Decline together on the invitation page (0.7.2a spec 5.1). One owner for the
// "declined" state, so once the person declines, Accept goes too and only the status line stays.

"use client";

import { useState } from "react";

import { AcceptButton } from "./accept-button";
import { DeclineButton } from "./decline-button";

export function InviteActions({ invitationId, placeName }: { invitationId: string; placeName: string }) {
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
      <AcceptButton invitationId={invitationId} storeName={placeName} />
      <DeclineButton invitationId={invitationId} placeName={placeName} onDeclined={() => setDeclined(true)} />
    </>
  );
}
