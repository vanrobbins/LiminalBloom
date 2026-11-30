// "Also here" (0.7.2b spec 4.3): the other people in this planogram's room, three avatars and "+N", each named with
// their status for a screen reader. When the connection drops it says "Live updates paused" in a polite live region;
// saving still works and nothing else changes. The region is always on the page so a change in it is announced.

import { PresenceDot } from "@/components/presence/presence-dot";
import type { PersonPresence, PresenceStatus } from "@/lib/presence/merge";
import type { RealtimeStatus } from "@/lib/realtime/types";

const MAX_SHOWN = 3;
const WORDS: Record<PresenceStatus, string> = { online: "Online", away: "Away", dnd: "Do not disturb" };

export function AlsoHere({ people, status }: { people: PersonPresence[]; status: RealtimeStatus }) {
  const paused = status === "paused";
  const shown = people.slice(0, MAX_SHOWN);
  const more = people.length - shown.length;
  const visible = paused || people.length > 0;
  return (
    <div data-also-here aria-live="polite" className={visible ? "flex flex-wrap items-center justify-end gap-2 text-sm text-ink-muted" : "sr-only"}>
      {people.length > 0 ? <span>Also here</span> : null}
      {shown.map((p) => (
        <span key={p.userId} role="img" aria-label={`${p.name}, ${WORDS[p.status]}${p.statusText ? `: ${p.statusText}` : ""}`} title={p.statusText ? `${p.name}: ${p.statusText}` : p.name} className="relative flex size-8 items-center justify-center rounded-full bg-raised text-xs font-medium text-ink ring-1 ring-line">
          {p.initials}
          <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex rounded-full bg-raised">
            <PresenceDot status={p.status} />
          </span>
        </span>
      ))}
      {more > 0 ? <span>{`+${more}`}</span> : null}
      {paused ? <span>Live updates paused</span> : null}
    </div>
  );
}
