// Review rounds against the dev database (0.7.5 spec §3, §4, §8): sending at a version, the open-round guard on each
// draft write, and the publishes closing a round in their own batch. Permissions are the actions' job, not tested here.

import { asc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramReviews } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { dropStores } from "@/lib/products/test-stores";

import { publishAdjustment } from "./adjust-publish";
import { loadAdjustments } from "./adjust-queries";
import { discardAdjustment, setChange } from "./adjust-write";
import { publishDraft, publishStatements, restoreVersion } from "./publish";
import { loadPlanogram } from "./queries";
import { cleanNote, openReview, requestChanges, reviewHistory, sendForReview, waitingReviews, withdrawReview } from "./review";
import { openDraft, publishedPlanogram, VAN, type Published } from "./test-adjust-flow";
import { discardDraft, saveChange, startDraft } from "./write";
import { scopeFor } from "./write-core";

afterAll(dropStores);

const JO = { id: null, name: "Jo" };
const SAM = { id: null, name: "Sam" };
const roundsOf = (store: string) => db.select().from(planogramReviews).where(eq(planogramReviews.storeId, store)).orderBy(asc(planogramReviews.createdAt));
const rowOf = async (s: Published) => (await loadPlanogram(s.store, s.f.fixtureId)).row;

/** A published Version 1 with a planogram draft on top (a Pocket Tee beside the pant), ready to send. */
async function withPlanogramDraft(label: string) {
  const s = await publishedPlanogram(label);
  expect(await startDraft(s.store, s.f.fixtureId, (await rowOf(s))?.version ?? 0)).toEqual({ status: "saved" });
  expect(await addTee(s, 4)).toMatchObject({ status: "saved" });
  return s;
}
const addTee = (s: Published, col: number) =>
  saveChange(s.store, s.f.fixtureId, { kind: "add", productId: s.tee, fields: { faceId: s.f.faceId, presentation: "folded", col, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 3 } });
const sendPlanogram = async (s: Published, note: string | null = null) => sendForReview(s.store, s.f.fixtureId, null, (await rowOf(s))?.version ?? 0, JO, note);

/** A published Version 1 with a Quick Adjust draft holding one change (the pant emptied), and a second tile free to change. */
async function withAdjustmentDraft(label: string) {
  const s = await publishedPlanogram(label, true);
  const draft = await openDraft(s);
  expect(await setChange(s.store, s.f.fixtureId, draft.id, s.target, { kind: "empty" }, null)).toEqual({ status: "saved" });
  return { s, draftId: draft.id };
}
const adjustmentOf = async (s: Published) => (await loadAdjustments(s.store, (await rowOf(s))?.id ?? "")).draft;
const sendAdjustment = async (s: Published, id: string) => sendForReview(s.store, s.f.fixtureId, id, (await adjustmentOf(s))?.version ?? 0, JO, "Emptied the pant");

describe("sendForReview", () => {
  it("sends a planogram draft at its version, with a trimmed note", async () => {
    const s = await withPlanogramDraft("rev-send");
    const version = (await rowOf(s))?.version ?? 0;
    const sent = await sendPlanogram(s, "  Moved denim  ");
    expect(sent).toMatchObject({ status: "sent" });
    expect(await roundsOf(s.store)).toMatchObject([{ state: "waiting", adjustmentId: null, draftVersion: version, sentByName: "Jo", sentNote: "Moved denim", decidedAt: null }]);
    expect(await openReview(s.store, (await rowOf(s))?.id ?? "", null)).toMatchObject({ sentByName: "Jo", state: "waiting" });
    expect(await waitingReviews(s.store)).toMatchObject([{ kind: "planogram", sentByName: "Jo", sentNote: "Moved denim", fixtureId: s.f.fixtureId }]);
  });

  it("is refused when the draft moved, or there is no draft", async () => {
    const s = await withPlanogramDraft("rev-moved");
    const version = (await rowOf(s))?.version ?? 0;
    expect(await sendForReview(s.store, s.f.fixtureId, null, version - 1, JO, null)).toEqual({ status: "draft-changed" });
    expect(await roundsOf(s.store)).toEqual([]);
    const bare = await publishedPlanogram("rev-nodraft");
    expect(await sendForReview(bare.store, bare.f.fixtureId, null, (await rowOf(bare))?.version ?? 0, JO, null)).toEqual({ status: "draft-changed" });
  });

  it("sends a Quick Adjust draft at its version, and refuses a moved one", async () => {
    const { s, draftId } = await withAdjustmentDraft("rev-send-adj");
    const draft = await adjustmentOf(s);
    expect(await sendForReview(s.store, s.f.fixtureId, draftId, (draft?.version ?? 0) - 1, JO, null)).toEqual({ status: "draft-changed" });
    expect(await sendAdjustment(s, draftId)).toMatchObject({ status: "sent" });
    expect(await roundsOf(s.store)).toMatchObject([{ state: "waiting", adjustmentId: draftId, draftVersion: draft?.version }]);
    expect(await waitingReviews(s.store)).toMatchObject([{ kind: "adjustment" }]);
  });

  it("lets one of two sends at the same moment win, and tells the other about the open round", async () => {
    const s = await withPlanogramDraft("rev-race-send");
    const version = (await rowOf(s))?.version ?? 0;
    const results = await Promise.all([sendForReview(s.store, s.f.fixtureId, null, version, JO, null), sendForReview(s.store, s.f.fixtureId, null, version, SAM, null)]);
    expect(results.map((r) => r.status).sort()).toEqual(["already-waiting", "sent"]);
    expect(await roundsOf(s.store)).toHaveLength(1);
    const loser = results.find((r) => r.status === "already-waiting");
    expect(loser).toMatchObject({ round: { state: "waiting" } });
  });

  it("trims a note to 300 characters, and empty means none", () => {
    expect(cleanNote("  hi ")).toBe("hi");
    expect(cleanNote("   ")).toBeNull();
    expect(cleanNote("x".repeat(400))).toHaveLength(300);
  });
});

describe("the open-round guard on planogram drafts", () => {
  it("refuses saveChange, discardDraft and restoreVersion while waiting", async () => {
    const s = await withPlanogramDraft("rev-guard");
    await sendPlanogram(s);
    const row = await rowOf(s);
    const before = await roundsOf(s.store);
    expect(await addTee(s, 2)).toMatchObject({ status: "in-review", by: "Jo", at: expect.any(Date) });
    expect(await discardDraft(s.store, s.f.fixtureId, row?.version ?? 0)).toMatchObject({ status: "in-review", by: "Jo" });
    expect(await restoreVersion(s.store, s.f.fixtureId, row?.version ?? 0, 1)).toMatchObject({ status: "in-review", by: "Jo" });
    expect(await rowOf(s)).toEqual(row); // nothing moved
    expect(await roundsOf(s.store)).toEqual(before);
  });

  it.each(["changes_requested", "withdrawn"] as const)("allows them again after %s", async (how) => {
    const s = await withPlanogramDraft(`rev-unlock-${how}`);
    await sendPlanogram(s);
    const [round] = await roundsOf(s.store);
    const closed = how === "withdrawn" ? await withdrawReview(s.store, round.id, round.version, SAM) : await requestChanges(s.store, round.id, round.version, SAM, "Swap the knit");
    expect(closed).toEqual({ status: "saved" });
    expect(await roundsOf(s.store)).toMatchObject([{ state: how, decidedByName: "Sam", decidedNote: how === "withdrawn" ? null : "Swap the knit" }]);
    expect((await roundsOf(s.store))[0].decidedAt).toBeInstanceOf(Date);
    expect(await addTee(s, 2)).toMatchObject({ status: "saved" });
    expect(await restoreVersion(s.store, s.f.fixtureId, (await rowOf(s))?.version ?? 0, 1)).toMatchObject({ status: "saved" });
    expect(await discardDraft(s.store, s.f.fixtureId, (await rowOf(s))?.version ?? 0)).toEqual({ status: "saved" });
  });

  it("does not lock a Quick Adjust, nor does an adjustment round lock the planogram", async () => {
    const s = await withPlanogramDraft("rev-layers");
    const draft = await openDraft(s);
    await sendPlanogram(s);
    expect(await setChange(s.store, s.f.fixtureId, draft.id, s.target, { kind: "empty" }, null)).toEqual({ status: "saved" });
    const [round] = await roundsOf(s.store);
    await withdrawReview(s.store, round.id, round.version, SAM);
    expect(await sendAdjustment(s, draft.id)).toMatchObject({ status: "sent" });
    expect(await addTee(s, 2)).toMatchObject({ status: "saved" });
  });
});

describe("the open-round guard on Quick Adjust drafts", () => {
  it("refuses setChange and discardAdjustment while waiting", async () => {
    const { s, draftId } = await withAdjustmentDraft("rev-adj-guard");
    await sendAdjustment(s, draftId);
    const draft = await adjustmentOf(s);
    expect(await setChange(s.store, s.f.fixtureId, draftId, s.teeTarget, { kind: "empty" }, null)).toMatchObject({ status: "in-review", by: "Jo", at: expect.any(Date) });
    expect(await discardAdjustment(s.store, s.f.fixtureId, draftId, draft?.version ?? 0)).toMatchObject({ status: "in-review", by: "Jo" });
    expect(await adjustmentOf(s)).toEqual(draft);
  });

  it.each(["changes_requested", "withdrawn"] as const)("allows them again after %s", async (how) => {
    const { s, draftId } = await withAdjustmentDraft(`rev-adj-unlock-${how}`);
    await sendAdjustment(s, draftId);
    const [round] = await roundsOf(s.store);
    if (how === "withdrawn") await withdrawReview(s.store, round.id, round.version, SAM);
    else await requestChanges(s.store, round.id, round.version, SAM, "Keep the pant");
    expect(await setChange(s.store, s.f.fixtureId, draftId, s.teeTarget, { kind: "empty" }, null)).toEqual({ status: "saved" });
    const draft = await adjustmentOf(s);
    expect(await discardAdjustment(s.store, s.f.fixtureId, draftId, draft?.version ?? 0)).toEqual({ status: "saved" });
  });
});

describe("deciding a round", () => {
  it("lets one of two reviewers at the same moment win and tells the other what happened", async () => {
    const s = await withPlanogramDraft("rev-race-decide");
    await sendPlanogram(s);
    const [round] = await roundsOf(s.store);
    const results = await Promise.all([requestChanges(s.store, round.id, round.version, SAM, "Too crowded"), withdrawReview(s.store, round.id, round.version, JO)]);
    expect(results.map((r) => r.status).sort()).toEqual(["already-decided", "saved"]);
    const [after] = await roundsOf(s.store);
    expect(results.find((r) => r.status === "already-decided")).toMatchObject({ state: after.state, by: after.decidedByName });
    expect(after.version).toBe(round.version + 1);
  });

  it("refuses a stale version, needs a note to send back, and keeps the history newest first", async () => {
    const s = await withPlanogramDraft("rev-history");
    await sendPlanogram(s, "first");
    const [one] = await roundsOf(s.store);
    expect(await withdrawReview(s.store, one.id, one.version + 3, SAM)).toMatchObject({ status: "already-decided", state: "waiting" });
    await expect(requestChanges(s.store, one.id, one.version, SAM, "   ")).rejects.toThrow();
    await requestChanges(s.store, one.id, one.version, SAM, "Needs work");
    await addTee(s, 2);
    await sendPlanogram(s, "second");
    const history = await reviewHistory(s.store, (await rowOf(s))?.id ?? "", null);
    expect(history.map((r) => [r.sentNote, r.state])).toEqual([["second", "waiting"], ["first", "changes_requested"]]);
  });
});

describe("publishing closes the round in its own batch", () => {
  it("a full publish closes a waiting planogram round as published, with the publisher's name", async () => {
    const s = await withPlanogramDraft("rev-publish");
    await sendPlanogram(s);
    const row = await rowOf(s);
    expect(await publishDraft(s.store, s.f.fixtureId, row?.version ?? 0, row?.basedOnVersion ?? null, null, SAM)).toEqual({ status: "saved", number: 2 });
    expect(await roundsOf(s.store)).toMatchObject([{ state: "published", decidedByName: "Sam" }]);
    expect((await roundsOf(s.store))[0].decidedAt).toBeInstanceOf(Date);
  });

  it("a publish with no round touches nothing", async () => {
    const s = await withPlanogramDraft("rev-publish-none");
    const row = await rowOf(s);
    expect(await publishDraft(s.store, s.f.fixtureId, row?.version ?? 0, row?.basedOnVersion ?? null, null, SAM)).toEqual({ status: "saved", number: 2 });
    expect(await roundsOf(s.store)).toEqual([]);
  });

  it("a refused publish leaves the round waiting", async () => {
    const s = await withPlanogramDraft("rev-publish-refused");
    await sendPlanogram(s);
    const { row, draft } = await loadPlanogram(s.store, s.f.fixtureId);
    const scope = await scopeFor(s.store, s.f.fixtureId);
    if (!row || !draft || !scope) throw new Error("setup");
    await expect(withStore(s.store, publishStatements(s.store, scope, { ...row, version: row.version + 5 }, draft, null, SAM))).rejects.toThrow(/layout_conflict:planogram/);
    expect(await roundsOf(s.store)).toMatchObject([{ state: "waiting", decidedAt: null }]);
  });

  it("a full publish ends a waiting Quick Adjust round (ended, new_version)", async () => {
    const { s, draftId } = await withAdjustmentDraft("rev-publish-ends");
    await sendAdjustment(s, draftId);
    expect(await startDraft(s.store, s.f.fixtureId, (await rowOf(s))?.version ?? 0)).toEqual({ status: "saved" });
    const row = await rowOf(s);
    expect(await publishDraft(s.store, s.f.fixtureId, row?.version ?? 0, row?.basedOnVersion ?? null, null, SAM)).toEqual({ status: "saved", number: 2 });
    expect(await roundsOf(s.store)).toMatchObject([{ adjustmentId: draftId, state: "ended", endedReason: "new_version" }]);
    expect((await roundsOf(s.store))[0].decidedAt).toBeInstanceOf(Date);
  });

  it("a Quick Adjust publish closes its own round as published", async () => {
    const { s, draftId } = await withAdjustmentDraft("rev-publish-adj");
    await sendAdjustment(s, draftId);
    const draft = await adjustmentOf(s);
    expect(await publishAdjustment(s.store, s.f.fixtureId, draftId, draft?.version ?? 0, VAN)).toEqual({ status: "saved" });
    expect(await roundsOf(s.store)).toMatchObject([{ adjustmentId: draftId, state: "published", decidedByName: "Van" }]);
  });
});
