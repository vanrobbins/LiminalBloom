// "Send the link again" for the confirmation mail: the sign-up check-your-email state, /verify-email and Account.
// The address comes from the session on the server when there is one; `email` is for the signed-out sign-up state.

"use client";

import { useState } from "react";

import { sendConfirmLink, type SendLinkResult } from "@/app/(auth)/verify-email/actions";
import { Button } from "@/components/ui/button";
import { CONNECTION_ERROR } from "@/lib/connection-error";

/** The line under the button for each answer. */
export function sendLinkText(result: SendLinkResult): string {
  switch (result.status) {
    case "sent":
      return "Sent. Check your email.";
    case "confirmed":
      return "Your email is already confirmed.";
    case "limited":
      return result.retryAfterSec > 3600 ? "That's enough links for today. Try again tomorrow." : `Wait ${result.retryAfterSec <= 60 ? "a minute" : "a while"} before asking again.`;
    case "failed":
      return "Couldn't send it. Try again in a minute.";
  }
}

export function SendLinkButton({ email, next, label = "Send the link again", variant = "secondary" }: { email?: string; next?: string | null; label?: string; variant?: "secondary" | "ghost" }) {
  const [pending, setPending] = useState(false);
  const [line, setLine] = useState<string | null>(null);

  async function send() {
    setPending(true);
    setLine(null);
    try {
      setLine(sendLinkText(await sendConfirmLink(email, next ?? undefined)));
    } catch {
      setLine(CONNECTION_ERROR);
    }
    setPending(false);
  }

  return (
    <>
      <Button type="button" variant={variant} loading={pending} loadingText="Sending…" onClick={() => void send()}>
        {label}
      </Button>
      {line ? (
        <p role="status" className="text-sm text-ink-muted">
          {line}
        </p>
      ) : null}
    </>
  );
}
