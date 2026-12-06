// The rows a draft starts from, shared by `startDraft` and Auto-Build (0.8.8 spec §4.3 item 3): what the model is shown for a fixture with
// no draft is exactly what Accept's `startDraft` will make, because both call this. The latest published version's rows (an overlap kept so
// Publish waits until it is moved), else what is on the floor now.

import "server-only";

import { floorLocations, productFits } from "../draft-sources";
import type { PublishedVersion } from "../queries";
import { restoreRows, type RestoredRow } from "../restore";
import type { PlanogramScope } from "../types";

export async function baseRows(storeId: string, scope: PlanogramScope, latest: Pick<PublishedVersion, "placements"> | null): Promise<RestoredRow[]> {
  if (!latest) return floorLocations(storeId, scope.faces.map((f) => f.faceId));
  return restoreRows(latest.placements, scope.faces, await productFits(storeId, latest.placements.map((p) => p.productId)), true).rows;
}
