// The button every AI feature uses (0.8.7 spec §4.3; the first one ships in 0.8.8). It reads the `AiStatus` the server gave the page:
// ready, it is a normal Button and says how many requests are left today when there is a limit; otherwise it stays focusable with
// `aria-disabled`, a name tip says why, and a line under it says the same in words. Only someone who can connect AI gets a link to
// the Store page; everyone else reads the plain sentence. It never sends a request itself: `onClick` is the caller's.

"use client";

import Link from "next/link";

import { Button, type ButtonVariant } from "@/components/ui/button";
import { NameTip } from "@/components/ui/tooltip";
import type { AiStatus } from "@/lib/ai/status";

/** The sentence for a status that is not ready, and whether it is the "go connect it" one. */
export function whyNotReady(status: AiStatus): { text: string; connect: boolean } | null {
  switch (status.state) {
    case "ready":
      return null;
    case "off":
      return { text: "AI is turned off for the app right now.", connect: false };
    case "not_connected":
      return status.canConnect ? { text: "Connect AI on the Store page.", connect: true } : { text: "AI isn't connected for this store yet.", connect: false };
    case "capped":
      return { text: `You've used today's ${status.dailyCap} AI requests. More tomorrow.`, connect: false };
  }
}

type AiButtonProps = {
  status: AiStatus;
  variant?: ButtonVariant;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  children: React.ReactNode;
};

export function AiButton({ status, variant = "secondary", onClick, children }: AiButtonProps) {
  const why = whyNotReady(status);
  const left = status.dailyCap !== null ? Math.max(0, status.dailyCap - status.usedToday) : null;
  if (!why) {
    return (
      <div className="flex flex-col items-start gap-1">
        <Button variant={variant} onClick={onClick}>
          {children}
        </Button>
        {left !== null ? <p className="text-sm tabular-nums text-ink-muted">{left} of {status.dailyCap} left today</p> : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <NameTip label={why.text}>
        {/* Focusable on purpose (aria-disabled, not disabled), so the tip reaches a keyboard and a screen reader. */}
        <Button variant={variant} aria-disabled="true" className="cursor-not-allowed opacity-60" onClick={(event) => event.preventDefault()}>
          {children}
        </Button>
      </NameTip>
      <p className="text-sm text-ink-muted">
        {why.connect ? (
          <Link href="/store#ai" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
            {why.text}
          </Link>
        ) : (
          why.text
        )}
      </p>
    </div>
  );
}
