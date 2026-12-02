// What each tab publishes about itself and how the room's peers become one entry per person (0.7.2b spec 4.1, 4.2).
// Pure: no database, no browser. Identity (userId, name, initials) comes from the Peer, which comes from the signed
// token; the payload is the peer's own unchecked word and is only trusted for status, page, selection and drag.

import { z } from "zod";

import type { ReviewSignal } from "@/lib/planograms/review-signal";
import type { Peer } from "@/lib/realtime/types";

export const AWAY_AFTER_MS = 5 * 60 * 1000;
export const STATUS_TEXT_MAX = 60;

const statusSchema = z.enum(["online", "away", "dnd"]);
const dragSchema = z.object({
  placementId: z.string().max(100),
  /** Where the tile would land, when that is not the face it is on (a table set). */
  faceId: z.string().max(100).optional(),
  col: z.number().finite(),
  row: z.number().finite(),
  colSpan: z.number().finite(),
  rowSpan: z.number().finite(),
});

export type PresenceStatus = z.infer<typeof statusSchema>;
export type PresenceDrag = z.infer<typeof dragSchema>;
export type PresencePayload = {
  status: PresenceStatus;
  statusText: string | null;
  /** ms epoch of when this status was chosen (or loaded): the tab with the newest one speaks for the person. */
  statusAt?: number;
  page: "people" | "planogram";
  hidden: boolean;
  hiddenSince?: number;
  selection?: string;
  drag?: PresenceDrag;
  /** A review round this tab just sent or closed (review-signal.ts); an event for peers, never shown as presence. */
  review?: ReviewSignal;
};

/** Safe defaults for anything missing or wrong: Online, no text, on People, tab visible. */
export function parsePresence(state: unknown): PresencePayload {
  const o = state && typeof state === "object" ? (state as Record<string, unknown>) : {};
  const status = statusSchema.safeParse(o.status);
  const rawText = o.statusText;
  const text = typeof rawText === "string" ? rawText.trim() : null;
  // A bad status, or text that is not a string or is too long, shows as Online with no text (spec 4.1).
  const ok = status.success && (rawText == null || (text !== null && text.length <= STATUS_TEXT_MAX));
  const drag = dragSchema.safeParse(o.drag);
  const hidden = o.hidden === true;
  return {
    status: ok ? status.data : "online",
    statusText: ok && text ? text : null,
    statusAt: typeof o.statusAt === "number" && Number.isFinite(o.statusAt) ? o.statusAt : undefined,
    page: o.page === "planogram" ? "planogram" : "people",
    hidden,
    hiddenSince: hidden && typeof o.hiddenSince === "number" && Number.isFinite(o.hiddenSince) ? o.hiddenSince : undefined,
    selection: typeof o.selection === "string" && o.selection.length <= 100 ? o.selection : undefined,
    drag: drag.success ? drag.data : undefined,
  };
}

export type PersonPresence = {
  userId: string;
  name: string;
  initials: string;
  /** What to show: dnd if chosen; else away if chosen or every tab hidden 5 minutes; else online. */
  status: PresenceStatus;
  statusText: string | null;
  tabs: number;
};

export function mergePeople(peers: Peer[], now: number): PersonPresence[] {
  const byUser = new Map<string, { peer: Peer; payloads: PresencePayload[] }>();
  for (const peer of peers) {
    const entry = byUser.get(peer.userId) ?? { peer, payloads: [] };
    entry.payloads.push(parsePresence(peer.state));
    byUser.set(peer.userId, entry);
  }
  return [...byUser.values()].map(({ peer, payloads }) => {
    // The tab whose status was chosen last speaks for the person (a status set in one tab may not have reached the others);
    // a tie, or tabs that carry no time, goes to the first that is not plain online.
    const chosen = payloads.reduce((best, p) => {
      const a = p.statusAt ?? -Infinity;
      const b = best.statusAt ?? -Infinity;
      return a > b || (a === b && best.status === "online" && p.status !== "online") ? p : best;
    });
    const allHidden = payloads.every((p) => p.hidden && p.hiddenSince !== undefined && now - p.hiddenSince >= AWAY_AFTER_MS);
    const status: PresenceStatus = chosen.status === "dnd" ? "dnd" : chosen.status === "away" || allHidden ? "away" : "online";
    return {
      userId: peer.userId,
      name: peer.name,
      initials: peer.initials,
      status,
      statusText: chosen.statusText,
      tabs: payloads.length,
    };
  });
}

/** What one tab publishes as its awareness state. */
export function ownPresence(args: {
  status: PresenceStatus;
  statusText: string | null;
  statusAt?: number;
  page: "people" | "planogram";
  hidden: boolean;
  hiddenSince?: number;
  selection?: string;
  drag?: PresenceDrag;
  review?: ReviewSignal;
}): PresencePayload {
  return {
    status: args.status,
    statusText: args.statusText,
    statusAt: args.statusAt,
    page: args.page,
    hidden: args.hidden,
    hiddenSince: args.hidden ? args.hiddenSince : undefined,
    selection: args.selection,
    drag: args.drag,
    review: args.review,
  };
}
