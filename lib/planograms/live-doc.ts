// The live planogram doc (0.7.2b spec 5.1): one Y.Map `draft` holding the latest draft the server confirmed.
// Pure functions over a Y.Doc, no network. Nothing here is saved anywhere; the server stays referee.

import * as Y from "yjs";
import { z } from "zod";

import { draftStateSchema } from "./schemas";
import type { DraftState, PlacementView } from "./types";

const goneVersionSchema = z.number().int().min(0);

export type LiveRead = { kind: "draft"; draft: DraftState } | { kind: "gone"; version: number } | null;

/** The whole draft in one transaction: placements set and removed to match exactly, `gone` cleared. */
export function writeDraft(doc: Y.Doc, draft: DraftState) {
  doc.transact(() => {
    const map = doc.getMap("draft");
    map.set("planogramVersion", draft.planogramVersion);
    map.set("gone", false);
    map.delete("goneVersion");
    let placements = map.get("placements") as Y.Map<PlacementView> | undefined;
    if (!(placements instanceof Y.Map)) {
      placements = new Y.Map<PlacementView>();
      map.set("placements", placements);
    }
    const keep = new Set(draft.placements.map((p) => p.id));
    for (const id of [...placements.keys()]) if (!keep.has(id)) placements.delete(id);
    // A JSON round trip drops undefined fields, which a doc can't carry.
    for (const p of draft.placements) placements.set(p.id, JSON.parse(JSON.stringify(p)) as PlacementView);
  });
}

/** Published or discarded: others reload. `version` is the planogramVersion of the draft that went, so a gone left in a persisted room never ends a newer draft. */
export function writeGone(doc: Y.Doc, version: number) {
  doc.transact(() => {
    const map = doc.getMap("draft");
    map.set("goneVersion", version);
    map.set("gone", true);
  });
}

/** What the doc says now: a draft that passes the check, gone, or null (empty or junk: ignored). */
export function readDraft(doc: Y.Doc): LiveRead {
  const map = doc.getMap("draft");
  if (map.get("gone") === true) {
    const gone = goneVersionSchema.safeParse(map.get("goneVersion"));
    // A gone without a valid version can't be placed against any draft: ignored like junk.
    return gone.success ? { kind: "gone", version: gone.data } : null;
  }
  const placements = map.get("placements");
  if (!(placements instanceof Y.Map)) return null;
  const parsed = draftStateSchema.safeParse({ planogramVersion: map.get("planogramVersion"), placements: [...placements.values()] });
  return parsed.success ? { kind: "draft", draft: parsed.data as DraftState } : null;
}
