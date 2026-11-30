// The live planogram doc (0.7.2b spec 5.1): one Y.Map `draft` holding the latest draft the server confirmed.
// Pure functions over a Y.Doc, no network. Nothing here is saved anywhere; the server stays referee.

import * as Y from "yjs";

import { draftStateSchema } from "./schemas";
import type { DraftState, PlacementView } from "./types";

export type LiveRead = { kind: "draft"; draft: DraftState } | { kind: "gone" } | null;

/** The whole draft in one transaction: placements set and removed to match exactly, `gone` cleared. */
export function writeDraft(doc: Y.Doc, draft: DraftState) {
  doc.transact(() => {
    const map = doc.getMap("draft");
    map.set("planogramVersion", draft.planogramVersion);
    map.set("gone", false);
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

/** Published or discarded: others reload. */
export function writeGone(doc: Y.Doc) {
  doc.getMap("draft").set("gone", true);
}

/** What the doc says now: a draft that passes the check, gone, or null (empty or junk: ignored). */
export function readDraft(doc: Y.Doc): LiveRead {
  const map = doc.getMap("draft");
  if (map.get("gone") === true) return { kind: "gone" };
  const placements = map.get("placements");
  if (!(placements instanceof Y.Map)) return null;
  const parsed = draftStateSchema.safeParse({ planogramVersion: map.get("planogramVersion"), placements: [...placements.values()] });
  return parsed.success ? { kind: "draft", draft: parsed.data as DraftState } : null;
}
