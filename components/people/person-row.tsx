// One person in the list. The buttons exist only where the server said the rank
// rule allows them (`canAct`); every other row is read-only.

import { UserMinus, UserRoundCog } from "lucide-react";

import { PresenceDot } from "@/components/presence/presence-dot";
import { Button } from "@/components/ui/button";
import { CollapseItem } from "@/components/ui/collapse-item";
import { EmailText } from "@/components/ui/email-text";
import type { PersonRow } from "@/lib/access/people-view";
import type { PresenceStatus } from "@/lib/presence/merge";
import { lastSeenText } from "@/lib/time/format";

/** `status` null means not here now: `lastSeen` (ISO) says when they were, or is null for someone never seen. */
export type RowPresence = { status: PresenceStatus | null; statusText: string | null; lastSeen: string | null; now: number };

type PersonRowProps = {
  person: PersonRow;
  /** The button is passed so focus can return to it when the dialog closes. */
  onChangeRole: (person: PersonRow, opener: HTMLElement) => void;
  onRemove: (person: PersonRow, opener: HTMLElement) => void;
  /** Removed: the row folds shut before the list reloads without it. */
  leaving?: boolean;
  /** Said on the row when the reload after a removal failed. */
  problem?: string;
  presence?: RowPresence;
};

export function PersonListItem({ person, onChangeRole, onRemove, leaving = false, problem, presence }: PersonRowProps) {
  const note = presence?.status ? presence.statusText : presence?.lastSeen ? lastSeenText(new Date(presence.lastSeen), new Date(presence.now)) : null;
  return (
    <CollapseItem leaving={leaving} className="flex flex-wrap items-center gap-3 bg-raised px-4 py-3">
      <span data-person-main className="flex min-w-[12ch] flex-1 basis-40 flex-col">
        <span className="flex items-baseline gap-2">
          {/* The dot, or a gap the same size for someone not here, so names line up down the list. */}
          <span className="inline-flex size-3 shrink-0 items-center self-center">{presence?.status ? <PresenceDot status={presence.status} /> : null}</span>
          <span className="font-medium text-ink wrap-break-word">
            {person.name}
            {person.isYou ? <span className="font-normal text-ink-muted"> (you)</span> : null}
          </span>
        </span>
        {note ? (
          <span data-presence-note className="pl-5 text-sm text-ink-muted wrap-break-word" suppressHydrationWarning>
            {note}
          </span>
        ) : null}
        {person.email ? <EmailText email={person.email} className="text-sm text-ink-muted" /> : null}
      </span>
      <span data-person-role className="text-sm text-ink-muted max-md:order-last max-md:basis-full max-md:pl-5 md:shrink-0">
        {person.roleName}
      </span>
      {person.canAct ? (
        <>
          <Button icon variant="secondary" data-change-role={person.memberId} onClick={(event) => onChangeRole(person, event.currentTarget)} aria-label={`Change role for ${person.name}`}>
            <UserRoundCog aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Button>
          <Button icon variant="quiet-danger" onClick={(event) => onRemove(person, event.currentTarget)} aria-label={`Remove ${person.name}`}>
            <UserMinus aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Button>
        </>
      ) : null}
      {problem ? (
        <p aria-hidden="true" className="w-full text-sm text-danger">
          {problem}
        </p>
      ) : null}
    </CollapseItem>
  );
}
