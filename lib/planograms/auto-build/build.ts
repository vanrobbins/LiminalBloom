// Building a proposal (0.8.8 spec §4.3). Server only. The caller (the action) has held the switch and passes the store and person from the
// session. Order matters: scope, faces, the review lock and the product list are all settled BEFORE `callAi`, so a request is never spent
// on something the app could refuse itself. The model's reply is data: parsed, then every row checked (check.ts); nothing here trusts it.

import "server-only";

import { callAi } from "@/lib/ai/call";
import type { AiFailure } from "@/lib/ai/types";

import { productFits } from "../draft-sources";
import { loadPlanogram } from "../queries";
import { productLooks } from "../product-looks";
import type { RestoredRow } from "../restore";
import { openReview } from "../review";
import type { Neighbour } from "../rules";
import { scopeFor } from "../write-core";
import { baseRows } from "./base";
import { checkProposal } from "./check";
import type { AutoBuildInput } from "./input";
import { parseProposal } from "./parse";
import { buildPrompt, type PromptProduct } from "./prompt";
import type { LeftOut, Proposal } from "./types";

export const RELOAD = "Reload and try again.";
export const NO_LAYOUT = "Auto-Build didn't return a layout. Try again.";
export const NOTHING_FIT = "Nothing fit. Try fewer products or another way to build.";

export type BuildResult =
  | { status: "proposal"; proposal: Proposal }
  | { status: "empty"; message: string; leftOut: LeftOut[] }
  | { status: "failed"; reason: AiFailure; message: string }
  | { status: "refused"; message: string }
  | { status: "in-review"; by: string; at: Date };

type BaseRow = RestoredRow & { id?: string; version?: number };
type Person = { userId: string; name: string; canConnect: boolean };

export async function buildProposal(storeId: string, person: Person, fixtureId: string, input: AutoBuildInput): Promise<BuildResult> {
  const scope = await scopeFor(storeId, fixtureId);
  if (!scope || !input.faceIds.every((id) => scope.faces.some((f) => f.faceId === id))) return { status: "refused", message: RELOAD };
  const { row, draft, latest } = await loadPlanogram(storeId, fixtureId);
  // The review lock first: a refusal the app can give itself never spends a request.
  const open = row ? await openReview(storeId, row.id, null) : null;
  if (open) return { status: "in-review", by: open.sentByName, at: open.createdAt };

  // A draft's rows carry ids and versions; a start-from base (what `startDraft` would make) has none yet.
  const base: BaseRow[] = draft ? draft.placements : await baseRows(storeId, scope, latest);
  const picked = new Set(input.faceIds);
  const onPicked = base.filter((b) => picked.has(b.faceId));
  const fits = await productFits(storeId, [...input.productIds, ...onPicked.map((b) => b.productId)]);
  const productIds = input.productIds.filter((id) => fits.has(id));
  if (productIds.length === 0) return { status: "refused", message: "Pick at least one product." };
  const looks = await productLooks(storeId, productIds);

  const faces = scope.faces.filter((f) => picked.has(f.faceId));
  // Fill must stay clear of everything on the picked faces; Rearrange starts them empty.
  const kept: Neighbour[] =
    input.mode === "fill"
      ? onPicked.map((b, i) => ({ id: b.id ?? `base-${i}`, faceId: b.faceId, productName: fits.get(b.productId)?.name ?? "another product", presentation: b.presentation, col: b.col, row: b.row, colSpan: b.colSpan, rowSpan: b.rowSpan }))
      : [];
  const products: PromptProduct[] = productIds.map((id) => {
    const fit = fits.get(id)!;
    const look = looks[id];
    return { id, name: fit.name, category: look?.categoryName ?? "", color: fit.color, swatch: look?.swatch, style: fit.styleName, brand: fit.brand, status: look?.status, priceCents: look?.priceCents, footprints: fit.footprints };
  });
  const prompt = buildPrompt({ mode: input.mode, fixtureName: scope.fixtureName, faces, kept, products, guidance: input.guidance });
  if (!prompt.ok) return { status: "refused", message: prompt.message };

  const reply = await callAi(storeId, person, { purpose: "auto_build", system: prompt.system, messages: [{ role: "user", content: prompt.user }], maxTokens: 4096 });
  if (!reply.ok) return { status: "failed", reason: reply.reason, message: reply.message };

  const parsed = parseProposal(reply.text);
  if (!parsed.readable) return { status: "failed", reason: "bad_response", message: NO_LAYOUT };
  const checked = checkProposal({ items: parsed.items, faceByRef: prompt.faceByRef, productByRef: prompt.productByRef, faces: scope.faces, faceIds: input.faceIds, kept, fits, productIds, unmatched: parsed.unmatched });
  if (checked.placements.length === 0) return { status: "empty", message: NOTHING_FIT, leftOut: checked.leftOut };
  const replaces = input.mode === "fill" ? [] : draft ? onPicked.flatMap((b) => (b.id && b.version ? [{ id: b.id, version: b.version }] : [])) : null;
  return {
    status: "proposal",
    proposal: { requestId: reply.requestId, mode: input.mode, faceIds: input.faceIds, baseVersion: row?.version ?? null, replaces, placements: checked.placements, leftOut: checked.leftOut, unmatched: checked.unmatched, note: parsed.note },
  };
}
