// The dot before a name on People (0.7.2b spec 4.3). Shape differs as well as colour: Online a filled circle,
// Away a ring with its lower half filled, Do not disturb a filled circle with a bar. The words are for a screen reader.

import type { PresenceStatus } from "@/lib/presence/merge";

const WORDS: Record<PresenceStatus, string> = { online: "Online", away: "Away", dnd: "Do not disturb" };

export function PresenceDot({ status }: { status: PresenceStatus }) {
  return (
    <>
      <svg aria-hidden="true" data-presence={status} viewBox="0 0 12 12" className="size-3 shrink-0">
        {status === "online" ? <circle cx="6" cy="6" r="5" className="fill-ok" /> : null}
        {status === "away" ? (
          <>
            <circle cx="6" cy="6" r="4.25" fill="none" strokeWidth="1.5" className="stroke-away" />
            <path d="M1.75 6a4.25 4.25 0 0 0 8.5 0z" className="fill-away" />
          </>
        ) : null}
        {status === "dnd" ? (
          <>
            <circle cx="6" cy="6" r="5.5" className="fill-danger" />
            <rect x="3" y="5" width="6" height="2" rx="0.5" className="fill-raised" />
          </>
        ) : null}
      </svg>
      <span className="sr-only">{WORDS[status]}</span>
    </>
  );
}
