// The invitations waiting in a person's own account (0.7.2a spec 5.2, 5.3, 5.5), on Home,
// Account and /welcome: place, role, who invited, when it ends, and Accept / Decline.
// Accept says "Joined {place}" in a live region (no toast, R2) and opens Home; a refusal is
// worded under the row; a declined row collapses away.

"use client";

import { Ban, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { acceptInvitationAction } from "@/app/invite/[id]/actions";
import { LocalTime } from "@/components/time/local-time";
import { Button } from "@/components/ui/button";
import { rowFocusTarget } from "@/components/ui/focus-near-row";
import { useAnnouncement } from "@/components/ui/use-announcement";
import type { InvitationForMe } from "@/lib/invitations/for-me";

import { DeclineConfirm } from "./decline-confirm";
import { acceptRefusalText, NETWORK_TEXT } from "./invite-text";

type ForMeListProps = {
  invitations: InvitationForMe[];
  /** Show only this many rows, then a link to `moreHref`. */
  limit?: number;
  moreHref?: string;
};

export function ForMeList({ invitations, limit, moreHref }: ForMeListProps) {
  const router = useRouter();
  const [said, say] = useAnnouncement();
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [joining, setJoining] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<InvitationForMe | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const list = useRef<HTMLUListElement>(null);
  // Where focus goes once the declined row is gone and the dialog has closed (found before either happens).
  const refocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!refocus.current) return;
    refocus.current.focus();
    refocus.current = null;
  }, [gone]);

  const rows = invitations.filter((i) => !gone.has(i.id));
  const shown = limit === undefined ? rows : rows.slice(0, limit);
  const more = rows.length - shown.length;

  async function accept(i: InvitationForMe) {
    setJoining(i.id);
    setNotes((n) => ({ ...n, [i.id]: "" }));
    try {
      const result = await acceptInvitationAction(i.id);
      if (result.status === "accepted") {
        say(`Joined ${i.placeName}`);
        // Stay disabled until Home replaces this one.
        router.replace("/home");
        router.refresh();
        return;
      }
      setNotes((n) => ({ ...n, [i.id]: acceptRefusalText(result, i.placeName) }));
    } catch {
      setNotes((n) => ({ ...n, [i.id]: NETWORK_TEXT }));
    }
    setJoining(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>
      <ul ref={list} className="flex flex-col gap-px overflow-hidden rounded-lg border border-line-subtle bg-line-subtle">
        {shown.map((i) => (
          <li key={i.id} data-invitation={i.id} className="flex flex-col gap-2 bg-raised px-4 py-3">
            <span className="flex flex-col">
              <span className="font-medium text-ink wrap-break-word">{i.placeName}</span>
              <span className="text-sm text-ink-muted">
                {i.roleName} · {i.inviterName ? `from ${i.inviterName} · ` : ""}Expires <LocalTime at={i.expiresAt} />
              </span>
            </span>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => accept(i)} loading={joining === i.id} loadingText="Joining…" disabled={joining !== null && joining !== i.id} aria-label={joining === i.id ? undefined : `Accept ${i.placeName}`}>
                <Check aria-hidden="true" strokeWidth={1.75} className="size-5" />
                Accept
              </Button>
              <Button variant="secondary" onClick={() => setDeciding(i)} disabled={joining !== null} aria-label={`Decline ${i.placeName}`}>
                <Ban aria-hidden="true" strokeWidth={1.75} className="size-5" />
                Decline
              </Button>
            </div>
            {notes[i.id] ? (
              <p role="alert" className="text-sm text-danger">
                {notes[i.id]}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {more > 0 && moreHref ? (
        <Link href={moreHref} className="inline-flex min-h-11 items-center self-start text-sm text-ink-muted underline-offset-4 hover:underline">
          All invitations, {more} more
        </Link>
      ) : null}
      {deciding ? (
        <DeclineConfirm
          invitationId={deciding.id}
          placeName={deciding.placeName}
          onClose={() => setDeciding(null)}
          onDeclined={() => {
            // The row and the dialog both go, which would drop focus to the page: it moves to the next row's first button (else the list's heading) after they have.
            const row = list.current?.querySelector(`[data-invitation="${deciding.id}"]`) ?? null;
            refocus.current = rowFocusTarget(row, list.current?.closest("section")?.querySelector<HTMLElement>("h2") ?? null);
            setGone((g) => new Set(g).add(deciding.id));
            setDeciding(null);
            say("Declined");
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
