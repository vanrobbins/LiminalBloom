// What a print page needs of one planogram (0.7.6 spec §6.2): the source chosen the way Planogram Detail chooses it,
// the entries to draw, the looks, and the words' inputs. Server only; the result is plain data for PrintablePlanogram.

import "server-only";

import type { PrintablePlanogramProps } from "@/components/planograms/printable/printable-planogram";
import type { Layout } from "@/lib/layout/types";

import { adjustedFloor, replacedSpots } from "./adjust";
import { planogramScope } from "./faces";
import { draftEntries, type PrintSource } from "./print";
import { productLooks } from "./product-looks";
import { loadPlanogram, loadVersion } from "./queries";
import type { SnapshotEntry } from "./types";

export type PrintPick = { version?: number; draft?: boolean };
export type PrintBase = Omit<PrintablePlanogramProps, "first" | "options">;

type Where = { storeId: string; storeName: string; layout: Layout; zoneName: string | null; timeZone: string };

/**
 * `pick.version` asks for a past version, `pick.draft` for the draft (only when `sees`: someone who may draft or
 * publish); otherwise the published version with its published Quick Adjust applied. Null when there is nothing to
 * print: not published, or its fixture has no faces left. (A missing `version` falls back to the published one, as Detail does.)
 */
export async function loadPrintable(where: Where, ownerId: string, pick: PrintPick, sees: boolean): Promise<PrintBase | null> {
  const scope = planogramScope(where.layout, ownerId);
  if (!scope || scope.faces.length === 0) return null;
  const state = await loadPlanogram(where.storeId, ownerId, true);
  const viewing = pick.version !== undefined && state.row ? await loadVersion(where.storeId, state.row.id, pick.version) : null;
  const base = { storeName: where.storeName, zoneName: where.zoneName, scope, dueDate: state.row?.dueDate ?? null, timeZone: where.timeZone };

  let source: PrintSource;
  let entries: SnapshotEntry[];
  let adjustmentAt: string | null = null;
  let replaced: string[] = [];
  if (viewing) {
    source = { kind: "past", version: viewing.number };
    entries = viewing.placements;
  } else if (pick.draft && sees && state.draft) {
    source = { kind: "draft" };
    entries = draftEntries(state.draft.placements, scope);
  } else if (state.latest) {
    const published = state.adjustments.published;
    source = { kind: "published", version: state.latest.number, publishedAt: state.latest.publishedAt.toISOString() };
    entries = published ? adjustedFloor(state.latest, published.changes) : state.latest.placements;
    adjustmentAt = published && published.changes.length > 0 ? (published.publishedAt?.toISOString() ?? null) : null;
    replaced = published ? [...replacedSpots(published.changes)] : [];
  } else {
    return null;
  }
  // A printout never carries a price (0.7.7): it would ride in the page's data even though nothing draws it.
  const looks = Object.fromEntries(
    Object.entries(await productLooks(where.storeId, entries.map((e) => e.productId))).map(([id, { priceCents: _price, ...look }]) => [id, look]),
  );
  return { ...base, source, entries, looks, adjustmentAt, replaced, marks: source.kind === "published" };
}
