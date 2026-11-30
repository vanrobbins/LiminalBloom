// The planogram's live room (0.7.2b spec 5): joins the draft's room while the editor is mounted. A save this device
// had confirmed is written into the doc; a change in the doc from someone else goes to takeIn (the draft hook decides:
// older drafts dropped, nothing mid-queue). The doc only ever carries drafts the server confirmed; nothing here saves.
// The editor also joins the store room (page "planogram"), so it counts as online on People.

"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { useOwnStatus } from "@/components/presence/own-status";
import { useHiddenSince, useStorePresence } from "@/components/presence/use-store-presence";
import { readDraft, writeDraft, writeGone, type LiveRead } from "@/lib/planograms/live-doc";
import type { DraftState } from "@/lib/planograms/types";
import { mergePeople, ownPresence, type PersonPresence } from "@/lib/presence/merge";
import { planogramRoom } from "@/lib/realtime/rooms";
import type { Peer, RealtimeStatus } from "@/lib/realtime/types";
import { useRoom } from "@/lib/realtime/use-room";

const TICK_MS = 30_000;

type Options = {
  /** Null: no live room (tests, a screen without a store). */
  storeId: string | null;
  fixtureId: string;
  /** Whether this screen shows a draft at all (those with planograms.draft): others still see who is here. */
  showDraft: boolean;
  /** The signed-in person: their other tabs are not "also here". */
  selfId?: string;
  takeIn: (read: LiveRead) => void;
  /** Set here: the draft hook calls it with each draft the server confirmed for this device. */
  onSavedRef?: RefObject<(draft: DraftState) => void>;
};

export function useLiveDraft({ storeId, fixtureId, showDraft, selfId, takeIn, onSavedRef }: Options): { people: PersonPresence[]; status: RealtimeStatus; writeGone: (version: number) => void } {
  const { room, status } = useRoom(storeId ? planogramRoom(storeId, fixtureId) : null);
  // Counts as online on People too.
  useStorePresence(storeId, "planogram");
  const own = useOwnStatus()?.own;
  const hiddenSince = useHiddenSince();
  const [peers, setPeers] = useState<Peer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const takeRef = useRef(takeIn);
  // True while this device writes, so its own update is not read back as someone else's.
  const writing = useRef(false);

  useEffect(() => {
    takeRef.current = takeIn;
  });

  useEffect(() => {
    room?.awareness.setLocalState(ownPresence({ status: own?.status ?? "online", statusText: own?.statusText ?? null, page: "planogram", hidden: hiddenSince !== null, hiddenSince: hiddenSince ?? undefined }));
  }, [room, own?.status, own?.statusText, hiddenSince]);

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

  const write = (fn: Parameters<NonNullable<typeof room>["transact"]>[0]) => {
    if (!room) return;
    writing.current = true;
    try {
      room.transact(fn);
    } catch {
      // Live updates are best effort: a failed write never fails the save that was confirmed.
    } finally {
      writing.current = false;
    }
  };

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
  return { people: room ? people : [], status, writeGone: (version) => write((doc) => writeGone(doc, version)) };
}
