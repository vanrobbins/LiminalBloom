// The Email line of Account's first card: the address, and whether it is confirmed with a way to send the link.

import { SendLinkButton } from "@/components/auth/send-link-button";
import type { EmailStatus } from "@/lib/email-status";

export function EmailRow({ email, status }: { email: string; status: EmailStatus }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between gap-4">
        <dt className="text-ink-muted">Email</dt>
        <dd className="break-all text-ink">{email}</dd>
      </div>
      {status === "confirmed" ? <p className="text-ink-muted">Confirmed</p> : null}
      {status === "unconfirmed" ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-ink-muted">Not confirmed</p>
          <SendLinkButton label="Send link" />
        </div>
      ) : null}
    </div>
  );
}
