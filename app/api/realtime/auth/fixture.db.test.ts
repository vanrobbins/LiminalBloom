// fixtureInReview against the dev database (0.7.5 spec §4.2, §8): true only while a round waits on the fixture's own
// planogram draft, in this store; a Quick Adjust round doesn't count, nor does another store's.

import { afterAll, describe, expect, it } from "vitest";

import { openReview, sendForReview, withdrawReview } from "@/lib/planograms/review";
import { loadPlanogram } from "@/lib/planograms/queries";
import { openDraft, publishedPlanogram } from "@/lib/planograms/test-adjust-flow";
import { setChange } from "@/lib/planograms/adjust-write";
import { startDraft, saveChange } from "@/lib/planograms/write";
import { dropStores } from "@/lib/products/test-stores";

import { fixtureInReview } from "./fixture";

afterAll(dropStores);

const JO = { id: null, name: "Jo" };

describe("fixtureInReview", { timeout: 30_000 }, () => {
  it("is true while the planogram draft waits, false before and after", async () => {
    const s = await publishedPlanogram("fir-plan");
    const other = await publishedPlanogram("fir-other");
    expect(await fixtureInReview(s.store, s.f.fixtureId)).toBe(false);
    await startDraft(s.store, s.f.fixtureId, (await loadPlanogram(s.store, s.f.fixtureId)).row?.version ?? 0);
    await saveChange(s.store, s.f.fixtureId, { kind: "add", productId: s.tee, fields: { faceId: s.f.faceId, presentation: "folded", col: 4, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 3 } });
    const row = (await loadPlanogram(s.store, s.f.fixtureId)).row;
    const sent = await sendForReview(s.store, s.f.fixtureId, null, row?.version ?? 0, JO, null);
    expect(sent).toMatchObject({ status: "sent" });
    expect(await fixtureInReview(s.store, s.f.fixtureId)).toBe(true);
    // Another store's fixture id under this store, or this fixture under another store, finds nothing.
    expect(await fixtureInReview(other.store, s.f.fixtureId)).toBe(false);
    expect(await fixtureInReview(s.store, other.f.fixtureId)).toBe(false);
    const round = await openReview(s.store, row?.id ?? "", null);
    expect(await withdrawReview(s.store, round?.id ?? "", round?.version ?? 0, JO)).toEqual({ status: "saved" });
    expect(await fixtureInReview(s.store, s.f.fixtureId)).toBe(false);
  });

  it("ignores a waiting Quick Adjust", async () => {
    const s = await publishedPlanogram("fir-adj");
    const draft = await openDraft(s);
    expect(await setChange(s.store, s.f.fixtureId, draft.id, s.target, { kind: "empty" }, null)).toEqual({ status: "saved" });
    const current = (await loadPlanogram(s.store, s.f.fixtureId, true)).adjustments.draft;
    expect(await sendForReview(s.store, s.f.fixtureId, draft.id, current?.version ?? 0, JO, null)).toMatchObject({ status: "sent" });
    expect(await fixtureInReview(s.store, s.f.fixtureId)).toBe(false);
  });
});
