// The live planogram doc (0.7.2b spec 5.1): one Y.Map `drafts`, one key `v{n}` per draft version, each a whole plain value (a draft or a gone). Yjs resolves every key on its own, so a draft is never a mix of two writers' halves; readers take the highest valid key.
// Pure functions over a Y.Doc, no network. Nothing here is saved anywhere; the server stays referee.

import * as Y from "yjs";
import { z } from "zod";

import { draftStateSchema } from "./schemas";
import type { DraftState } from "./types";

const entrySchema = z.discriminatedUnion("kind", [z.object({ kind: z.literal("draft"), draft: draftStateSchema }), z.object({ kind: z.literal("gone") })]);
const KEY = /^v(\d+)$/;

export type LiveRead = { kind: "draft"; draft: DraftState } | { kind: "gone"; version: number } | null;

/** Puts one whole value under its version's key, then drops the lower keys (a crossing writer's higher key survives either way). */
function put(doc: Y.Doc, version: number, value: unknown) {
  doc.transact(() => {
    const map = doc.getMap("drafts");
    // A JSON round trip drops undefined fields, which a doc can't carry.
    map.set(`v${version}`, JSON.parse(JSON.stringify(value)));
    for (const key of [...map.keys()]) {
      const n = KEY.exec(key);
      if (n && Number(n[1]) < version) map.delete(key);
    }
  });
}

/** The whole draft under its own version. */
export function writeDraft(doc: Y.Doc, draft: DraftState) {
  put(doc, draft.planogramVersion, { kind: "draft", draft });
}

/** Published or discarded: others reload. `version` is the planogramVersion of the draft that went, so a gone left in a persisted room never ends a newer draft. */
export function writeGone(doc: Y.Doc, version: number) {
  put(doc, version, { kind: "gone" });
}

/** What the doc says now: the highest version whose value passes the check (a junk key is skipped, never hides a valid one), or null. */
export function readDraft(doc: Y.Doc): LiveRead {
  const map = doc.getMap("drafts");
  let best: { version: number; read: NonNullable<LiveRead> } | null = null;
  for (const [key, value] of map.entries()) {
    const n = KEY.exec(key);
    if (!n) continue;
    const version = Number(n[1]);
    if (best && version <= best.version) continue;
    const parsed = entrySchema.safeParse(value);
    if (!parsed.success) continue;
    if (parsed.data.kind === "gone") best = { version, read: { kind: "gone", version } };
    else if (parsed.data.draft.planogramVersion === version) best = { version, read: { kind: "draft", draft: parsed.data.draft as DraftState } };
  }
  return best ? best.read : null;
}

// The review marker (0.7.5 spec 4.2): a separate Y.Map `meta`, key `review`, display only. The sender writes it after a send
// that went through so peers flip to read-only at once; the token route and the server's guards are the real lock.
const reviewSchema = z.object({ state: z.literal("waiting"), by: z.string().max(200) });
export type LiveReview = z.infer<typeof reviewSchema>;

/** Sets the marker, or clears it (withdrawn, sent back, published). */
export function writeReview(doc: Y.Doc, review: LiveReview | null) {
  doc.transact(() => {
    const map = doc.getMap("meta");
    if (review) map.set("review", JSON.parse(JSON.stringify(review)));
    else map.delete("review");
  });
}

/** The marker, or null when there is none or it fails the check. */
export function readReview(doc: Y.Doc): LiveReview | null {
  const parsed = reviewSchema.safeParse(doc.getMap("meta").get("review"));
  return parsed.success ? parsed.data : null;
}
