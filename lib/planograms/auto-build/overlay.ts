// A proposal laid over the draft (0.8.8 spec §4.4). Pure. A proposal is never saved: the canvas shows it over the base, minus what the person
// left out, re-checked against whatever the draft is now so a co-editor's new tile is never covered.

import type { Neighbour } from "../rules";
import type { PlanogramFace } from "../types";
import { recheckPlacements, SPOT_TAKEN } from "./check";
import type { Proposal, ProposedPlacement, Replaced } from "./types";

/** A draft row as the overlay reads it. */
export type BaseRow = Neighbour & { version: number };

/** The base tiles that stay on screen: Fill keeps every one; Rearrange hides the picked faces' (the proposal replaces them). */
export function visibleBase<T extends { faceId: string }>(proposal: Pick<Proposal, "mode" | "faceIds">, base: readonly T[]): T[] {
  if (proposal.mode === "fill") return [...base];
  const picked = new Set(proposal.faceIds);
  return base.filter((b) => !picked.has(b.faceId));
}

/** Rearrange only: the picked faces' draft rows are no longer exactly the rows the proposal was made over (a version moved, one vanished or landed). */
export function facesChanged(proposal: Pick<Proposal, "mode" | "faceIds" | "replaces">, base: readonly BaseRow[], draftNow = false): boolean {
  if (proposal.mode !== "rearrange") return false;
  // Made with no draft: a draft a peer has started since is a base the request was not made over.
  if (proposal.replaces === null) return draftNow;
  const picked = new Set(proposal.faceIds);
  const now = base.filter((b) => picked.has(b.faceId));
  return !sameReplaced(proposal.replaces, now.map((b) => ({ id: b.id, version: b.version })));
}

/** The same rows at the same versions, in any order. */
export function sameReplaced(a: readonly Replaced[], b: readonly Replaced[]): boolean {
  if (a.length !== b.length) return false;
  const versions = new Map(a.map((r) => [r.id, r.version]));
  return b.every((r) => versions.get(r.id) === r.version);
}

export type Live = {
  /** What to draw and what Accept would send: proposed rows not left out and still clear. */
  placements: ProposedPlacement[];
  /** Rows that now clash with the draft ("Spot taken since"), keyed by the row's key. */
  taken: Map<string, string>;
  facesChanged: boolean;
};

/** `leftOut` holds the keys the person left out. The check base is the draft's rows Fill must stay clear of; Rearrange's picked faces start empty. */
export function liveProposal(
  proposal: Proposal,
  leftOut: ReadonlySet<string>,
  base: readonly BaseRow[],
  faces: readonly PlanogramFace[],
  nameOf: (productId: string) => string,
  draftNow = false,
): Live {
  const picked = new Set(proposal.faceIds);
  const kept = proposal.mode === "fill" ? base : base.filter((b) => !picked.has(b.faceId));
  const wanted = proposal.placements.filter((p) => !leftOut.has(p.key));
  const { accepted, refused } = recheckPlacements(wanted, kept, faces, nameOf);
  return { placements: accepted, taken: new Map(refused.map((r) => [r.placement.key, r.reason === SPOT_TAKEN ? SPOT_TAKEN : r.reason])), facesChanged: facesChanged(proposal, base, draftNow) };
}
