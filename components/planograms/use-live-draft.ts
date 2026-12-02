// The planogram's live room (0.7.2b spec 5): joins the draft's room while the editor is mounted. A save this device
// had confirmed is written into the doc; a change in the doc from someone else goes to takeIn (the draft hook decides:
// older drafts dropped, nothing mid-queue). The doc only ever carries drafts the server confirmed; nothing here saves.
// The editor also joins the store room (page "planogram"), so it counts as online on People.

"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import type * as Y from "yjs";

import { useOwnStatus } from "@/components/presence/own-status";
import { useHiddenSince, useStorePresence } from "@/components/presence/use-store-presence";
import { readDraft, writeDraft, writeGone, type LiveRead } from "@/lib/planograms/live-doc";
import { signalsOf, type LatestRound, type ReviewSignal } from "@/lib/planograms/review-signal";
import type { DraftState } from "@/lib/planograms/types";
import { peerMarks, type PeerMark } from "@/lib/presence/marks";
import { mergePeople, ownPresence, type PersonPresence, type PresenceDrag, type PresenceStatus } from "@/lib/presence/merge";
import { planogramRoom } from "@/lib/realtime/rooms";
import type { Peer, RealtimeStatus } from "@/lib/realtime/types";
import { useRoom } from "@/lib/realtime/use-room";

const TICK_MS = 30_000;
/** Selection and drag go out at most 20 times a second; the last one always follows. */
export const FOCUS_GAP_MS = 50;
/** A queued write refused at "live" (not yet allowed to write) is tried again this many times in all, this far apart. */
const RETRY_TRIES = 3;
const RETRY_GAP_MS = 500;

type Write = (doc: Y.Doc) => void;
type Own = { status: PresenceStatus; statusText: string | null; statusAt?: number; hidden: boolean; hiddenSince?: number; selection?: string; drag?: PresenceDrag };

type Options = {
  /** Null: no live room (tests, a screen without a store). */
  storeId: string | null;
  fixtureId: string;
  /** Whether this screen shows a draft at all (those with planograms.draft): others still see who is here. */
  showDraft: boolean;
  /** The signed-in person: their other tabs are not "also here". */
  selfId?: string;
  /** What this device has selected, and where its drag would land: shared through awareness, never saved. */
  selection?: string | null;
  drag?: PresenceDrag | null;
  takeIn: (read: LiveRead) => void;
  /** A peer's review signal (review-signal.ts), once for each time the room's people change; the screen judges it against what the server rendered. */
  onReview?: (signal: ReviewSignal) => void;
  /** The newest round the server rendered into this page: a "waiting" signal this tab still holds for a round that shows closed here is dropped. */
  known?: LatestRound | null;
  /** Whether the draft is waiting for review: the connection's access follows it, so a change reconnects for a fresh token. */
  locked?: boolean;
  /** Set here: the draft hook calls it with each draft the server confirmed for this device. */
  onSavedRef?: RefObject<(draft: DraftState) => void>;
};

export function useLiveDraft({ storeId, fixtureId, showDraft, selfId, selection, drag, takeIn, onReview, known = null, locked = false, onSavedRef }: Options): { people: PersonPresence[]; marks: PeerMark[]; status: RealtimeStatus; writeGone: (version: number) => void; signalReview: (signal: ReviewSignal) => void } {
  const { room, status } = useRoom(storeId ? planogramRoom(storeId, fixtureId) : null);
  // Counts as online on People too.
  useStorePresence(storeId, "planogram");
  const shared = useOwnStatus();
  const own = shared?.own;
  const statusAt = shared?.statusAt;
  const hiddenSince = useHiddenSince();
  const [peers, setPeers] = useState<Peer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const takeRef = useRef(takeIn);
  const reviewRef = useRef(onReview);
  // True while this device writes, so its own update is not read back as someone else's.
  const writing = useRef(false);

  useEffect(() => {
    takeRef.current = takeIn;
    reviewRef.current = onReview;
  });

  // What this tab says about itself, as of the last render; the effects below send it.
  const latest = useRef<Own>({ status: "online", statusText: null, hidden: false });
  const sentAt = useRef(0);
  const sentKey = useRef("");
  // The review event this tab last announced; it stays in awareness until the tab leaves, so late joiners judge it too.
  const signal = useRef<ReviewSignal | undefined>(undefined);
  const dragKey = drag ? [drag.placementId, drag.faceId, drag.col, drag.row, drag.colSpan, drag.rowSpan].join() : "";
  const focusKey = `${selection ?? ""}|${dragKey}`;
  useEffect(() => {
    latest.current = { status: own?.status ?? "online", statusText: own?.statusText ?? null, statusAt, hidden: hiddenSince !== null, hiddenSince: hiddenSince ?? undefined, selection: selection ?? undefined, drag: drag ?? undefined };
  });

  const publish = (r: NonNullable<typeof room>) => {
    sentAt.current = Date.now();
    sentKey.current = focusKey;
    r.awareness.setLocalState(ownPresence({ ...latest.current, review: signal.current, page: "planogram" }));
  };

  useEffect(() => {
    if (room) publish(room);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the status and the room send at once; selection and drag have their own throttled effect
  }, [room, own?.status, own?.statusText, statusAt, hiddenSince]);

  useEffect(() => {
    if (!room || sentKey.current === focusKey) return;
    const wait = sentAt.current + FOCUS_GAP_MS - Date.now();
    if (wait <= 0) return publish(room);
    const t = setTimeout(() => publish(room), wait);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sends the latest value when the gap has passed
  }, [room, focusKey]);

  useEffect(() => {
    if (!room) return;
    const refresh = () => {
      setPeers(room.peers());
      setNow(Date.now());
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the room's people are read once on join, then on every change
    refresh();
    const off = room.onPeers(refresh);
    const tick = setInterval(refresh, TICK_MS);
    return () => {
      off();
      clearInterval(tick);
    };
  }, [room]);

  // The page moved on (the round this tab announced as waiting was closed): stop saying it waits, so peers do not reload for it again.
  useEffect(() => {
    const own = signal.current;
    if (!room || !own || own.state !== "waiting" || !known || known.id !== own.id || known.state === "waiting") return;
    signal.current = undefined;
    publish(room);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- publish only reads refs
  }, [room, known]);

  // Access follows the lock: the token said read while it waited, write after, and a token is fetched only on connect.
  const wasLocked = useRef(locked);
  useEffect(() => {
    if (wasLocked.current === locked) return;
    wasLocked.current = locked;
    room?.reconnect();
  }, [room, locked]);

  // The latest write the room refused because it was not connected yet (or again): sent once it is live and can write.
  // A newer write replaces it, since each carries a whole draft or a gone.
  const unsent = useRef<Write | null>(null);
  const attempt = (r: NonNullable<typeof room>, fn: Write) => {
    writing.current = true;
    try {
      return r.transact(fn);
    } catch {
      // Live updates are best effort: a failed write never fails the save that was confirmed.
      return true;
    } finally {
      writing.current = false;
    }
  };
  const write = (fn: Write) => {
    if (!room) return;
    unsent.current = attempt(room, fn) ? null : fn;
  };

  // Live can arrive a moment before the room says this person may write (getSelf lags), so a refused try is repeated, up to
  // 3 times 500 ms apart, with whatever is queued then (a newer write replaces it; none left, nothing to send).
  useEffect(() => {
    if (!room || status !== "live") return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      if (!unsent.current) return;
      if (attempt(room, unsent.current)) {
        unsent.current = null;
        return;
      }
      if (++tries < RETRY_TRIES) timer = setTimeout(flush, RETRY_GAP_MS);
    };
    flush();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the connection comes back; attempt only uses refs
  }, [room, status]);

  useEffect(() => {
    if (!room || !showDraft) return;
    const read = () => takeRef.current(readDraft(room.doc));
    const onUpdate = () => {
      if (!writing.current) read();
    };
    room.doc.on("update", onUpdate);
    // Joining late: whatever the doc already holds goes the same way (an older draft is dropped there).
    read();
    return () => room.doc.off("update", onUpdate);
  }, [room, showDraft]);

  useEffect(() => {
    if (onSavedRef) onSavedRef.current = (draft) => write((doc) => writeDraft(doc, draft));
  });

  const people = useMemo(() => mergePeople(peers, now).filter((p) => p.userId !== selfId), [peers, now, selfId]);
  const marks = useMemo(() => peerMarks(peers, selfId), [peers, selfId]);
  // Peers' review events, read as the room's people change (a joiner's earlier one too: the page judges whether it is news).
  useEffect(() => {
    for (const s of signalsOf(peers)) reviewRef.current?.(s);
  }, [peers]);
  return { people: room ? people : [], marks: room ? marks : [], status, writeGone: (version) => write((doc) => writeGone(doc, version)), signalReview: (s) => {
      signal.current = s;
      if (room) publish(room);
    },
  };
}
