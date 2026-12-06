// The Auto-Build proposal on this screen (0.8.8 spec §4.4–4.5): held in the browser, never saved. It is laid over the draft as tiles
// (itemsWithProposal-style: Fill keeps the base dimmed, Rearrange hides the picked faces' base), re-checked in render against whatever the draft
// is now, and left out tile by tile. Accept sends the rows still clear in one batch, takes the draft it returns, writes it to the live doc and
// clears the undo history; the toast's Undo sends the server's token back. Discard drops it and writes nothing.

"use client";

import { Undo2 } from "lucide-react";
import { useState, type RefObject } from "react";

import { acceptAutoBuildAction, undoAutoBuildAction } from "@/app/(app)/planograms/auto-build-actions";
import { liveProposal, visibleBase, type BaseRow } from "@/lib/planograms/auto-build/overlay";
import type { Proposal } from "@/lib/planograms/auto-build/types";
import type { DraftState, PlanogramScope } from "@/lib/planograms/types";
import { toast } from "@/lib/toast";

import type { PickedProduct } from "./auto-build-products";
import type { GridItem } from "./grid-items";

const CONNECTION = "Couldn't reach Auto-Build. Check the connection and try again.";
const FACES_CHANGED = "These faces changed while you looked.";

export type LeftOutLine = { name: string; faceLabel: string | null; reason: string };

type Options = {
  fixtureId: string;
  scope: PlanogramScope;
  /** What is on screen before a proposal: the draft's tiles, or the latest version's. */
  baseItems: readonly GridItem[];
  /** The draft taken as held (adopt) and written to the live doc, as a saved change is. */
  adopt: (draft: DraftState) => void;
  onSavedRef: RefObject<(draft: DraftState) => void>;
  /** The draft hook's `onLeaveRef`: its current value clears the undo history. */
  onLeaveRef: RefObject<() => void>;
  /** This Accept began the draft. */
  onStarted: () => void;
  /** The draft is waiting for review (a peer sent it): the page reloads read-only. */
  onInReview: () => void;
  /** A draft exists now: a Rearrange that began with none is then over a base a peer started. */
  hasDraft: boolean;
};

const rowOf = (i: GridItem): BaseRow => ({ id: i.id, faceId: i.faceId, productName: i.productName, presentation: i.presentation, col: i.col, row: i.row, colSpan: i.colSpan, rowSpan: i.rowSpan, depth: i.depth, version: (i as { version?: number }).version ?? 0 });

export function useAutoBuild({ fixtureId, scope, baseItems, adopt, onSavedRef, onLeaveRef, onStarted, onInReview, hasDraft }: Options) {
  const [held, setHeld] = useState<{ proposal: Proposal; picks: readonly PickedProduct[] } | null>(null);
  const [leftOutKeys, setLeftOutKeys] = useState<ReadonlySet<string>>(new Set());
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const proposal = held?.proposal ?? null;
  const pick = (productId: string) => held?.picks.find((p) => p.id === productId);
  const nameOf = (productId: string) => pick(productId)?.name ?? baseItems.find((i) => i.productId === productId)?.productName ?? "Product";
  const faceLabel = (faceId: string) => scope.faces.find((f) => f.faceId === faceId)?.label ?? null;

  const live = proposal ? liveProposal(proposal, leftOutKeys, baseItems.map(rowOf), scope.faces, nameOf, hasDraft) : null;

  const items: GridItem[] | null =
    proposal && live
      ? [
          ...visibleBase(proposal, baseItems).map((i) => (proposal.mode === "fill" ? { ...i, dimmed: true as const } : i)),
          ...live.placements.map(
            (p): GridItem => ({ id: p.key, faceId: p.faceId, productId: p.productId, productName: nameOf(p.productId), styleNumber: pick(p.productId)?.styleNumber ?? null, presentation: p.presentation, col: p.col, row: p.row, colSpan: p.colSpan, rowSpan: p.rowSpan, pieceCount: p.pieceCount, depth: 0, proposed: true, imageKey: null, categoryName: "", colorWord: pick(p.productId)?.color }),
          ),
        ]
      : null;

  /** What is not in the proposal, one line each: what the check dropped, what a co-editor took since, what the person left out. */
  const leftOut: LeftOutLine[] =
    proposal && live
      ? [
          ...proposal.leftOut.map((l) => ({ name: l.name, faceLabel: l.faceLabel, reason: l.reason })),
          ...proposal.placements.flatMap((p) => (live.taken.has(p.key) ? [{ name: nameOf(p.productId), faceLabel: faceLabel(p.faceId), reason: live.taken.get(p.key) as string }] : [])),
          ...proposal.placements.flatMap((p) => (leftOutKeys.has(p.key) ? [{ name: nameOf(p.productId), faceLabel: faceLabel(p.faceId), reason: "Left out by you" }] : [])),
        ]
      : [];

  const news = new Map<string, number>();
  for (const p of live?.placements ?? []) news.set(p.faceId, (news.get(p.faceId) ?? 0) + 1);

  function begin(next: Proposal, picks: readonly PickedProduct[]) {
    setHeld({ proposal: next, picks });
    setLeftOutKeys(new Set());
    setSelectedKey(null);
    setMessage(null);
  }
  function discard() {
    setHeld(null);
    setSelectedKey(null);
    setMessage(null);
  }
  function leaveOut(key: string) {
    setLeftOutKeys((now) => new Set(now).add(key));
    setSelectedKey(null);
  }
  /** A tap on a proposed tile selects it; base tiles do nothing in a proposal. */
  function onTile(id: string) {
    if (proposal?.placements.some((p) => p.key === id)) setSelectedKey((now) => (now === id ? null : id));
  }

  function take(draft: DraftState) {
    adopt(draft);
    onSavedRef.current(draft);
    onLeaveRef.current();
  }

  async function accept() {
    if (!proposal || !live || accepting || live.facesChanged || live.placements.length === 0) return;
    setAccepting(true);
    setMessage(null);
    try {
      const reply = await acceptAutoBuildAction(fixtureId, {
        mode: proposal.mode,
        faceIds: proposal.faceIds,
        baseVersion: proposal.baseVersion,
        replaces: proposal.replaces,
        placements: live.placements.map(({ productId, faceId, presentation, col, row, colSpan, rowSpan, pieceCount }) => ({ productId, faceId, presentation, col, row, colSpan, rowSpan, pieceCount })),
      });
      switch (reply.status) {
        case "saved": {
          if (reply.started) onStarted();
          take(reply.draft);
          discard();
          const undo = reply.undo;
          toast({
            tone: "success",
            title: `Auto-Build placed ${reply.placed} ${reply.placed === 1 ? "product" : "products"}`,
            description: reply.leftOut.length > 0 ? `${reply.leftOut.length} left out: ${[...new Set(reply.leftOut.map((l) => l.reason.toLowerCase()))].join(", ")}` : undefined,
            action: { label: "Undo", icon: Undo2, onSelect: () => void undoBuild(undo) },
          });
          break;
        }
        case "in-review":
          onInReview();
          break;
        default:
          if ("draft" in reply && reply.draft) {
            adopt(reply.draft);
            // A draft this Accept began before it was refused is a draft for the room too.
            onSavedRef.current(reply.draft);
          }
          setMessage(reply.message);
      }
    } catch {
      setMessage(CONNECTION);
    } finally {
      setAccepting(false);
    }
  }

  async function undoBuild(token: Parameters<typeof undoAutoBuildAction>[1]) {
    try {
      const reply = await undoAutoBuildAction(fixtureId, token);
      if (reply.status === "saved") {
        take(reply.draft);
        toast({ tone: "success", title: "Auto-Build undone" });
      } else if (reply.status === "in-review") {
        onInReview();
      } else {
        if (reply.draft) adopt(reply.draft);
        toast({ tone: "error", title: reply.message });
      }
    } catch {
      toast({ tone: "error", title: "Couldn't undo", description: "Check the connection and try again." });
    }
  }

  const facesChanged = live?.facesChanged ?? false;
  return {
    proposal,
    items,
    leftOut,
    unmatched: proposal?.unmatched ?? 0,
    placed: live?.placements.length ?? 0,
    news,
    selectedKey,
    selectedName: selectedKey && proposal ? nameOf(proposal.placements.find((p) => p.key === selectedKey)?.productId ?? "") : null,
    facesChanged,
    canAccept: !accepting && !facesChanged && (live?.placements.length ?? 0) > 0,
    accepting,
    message: facesChanged ? FACES_CHANGED : message,
    begin,
    discard,
    leaveOut,
    onTile,
    accept,
  };
}
