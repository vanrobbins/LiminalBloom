// Duplicate (0.7.8 spec §4.4): the same product with the same width, height, presentation and piece count, beside the
// original (placeNear), saved through the builder's add: one undo step, and the rules, version guard and review lock
// apply as for any add. Split from use-placement-actions.ts for the 200-line rule.

"use client";

import { fieldsOf } from "@/lib/planograms/builder/fields";
import { placeNear } from "@/lib/planograms/builder/place";
import type { Neighbour } from "@/lib/planograms/rules";
import type { PlacementView, PlanogramFace, PlanogramScope } from "@/lib/planograms/types";

import type { GridItem } from "./grid-items";
import type { useBuilder } from "./use-builder";
import { spotWords } from "./use-placement-actions";

type Options = {
  scope: PlanogramScope;
  face: PlanogramFace;
  placements: readonly PlacementView[];
  items: readonly GridItem[];
  isEditing: boolean;
  builder: ReturnType<typeof useBuilder>;
  select: (id: string | null) => void;
  showFace: (faceId: string) => void;
};

export function useDuplicate({ scope, face, placements, items, isEditing, builder, select, showFace }: Options) {
  return async function duplicate(item: GridItem): Promise<void> {
    // The shown face first, then the others.
    const faces = [face, ...scope.faces.filter((f) => f.faceId !== face.faceId)];
    const none = `No open spot fits another ${item.productName}. Make room, then try again.`;
    const pick = (others: readonly Neighbour[]) => placeNear(faces, others, fieldsOf(item), item) ?? none;
    // Nowhere to go: say so before a draft is started for it (with no draft the add starts one, and picks again).
    const first = pick(isEditing ? placements : items);
    if (typeof first === "string") return builder.say(first);
    const result = await builder.add(item.productId, pick);
    if (!result.saved) return builder.say(result.message ?? "Couldn't duplicate it. Try again.");
    const placed = result.draft.placements.find((p) => p.id === result.id);
    if (!placed) return;
    select(placed.id);
    if (!scope.isSet && placed.faceId !== face.faceId) showFace(placed.faceId);
    builder.say(`Duplicated ${item.productName} at ${spotWords(scope.faces, placed)}`);
  };
}
