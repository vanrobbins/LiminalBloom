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
import { shownRound } from "./review-words";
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
    // The send moves the draft's version up, and the round and the screen carry that new one.
    expect(sent).toMatchObject({ status: "sent", version: version + 1, at: expect.any(Date) });
    expect((await rowOf(s))?.version).toBe(version + 1);
    expect(await roundsOf(s.store)).toMatchObject([{ state: "waiting", adjustmentId: null, draftVersion: version + 1, sentByName: "Jo", sentNote: "Moved denim", decidedAt: null }]);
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
    expect(await roundsOf(s.store)).toMatchObject([{ state: "waiting", adjustmentId: draftId, draftVersion: (draft?.version ?? 0) + 1 }]);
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

  it("a send racing a save on the old version: only one lands, and a waiting round always holds the draft as it is", async () => {
    for (const n of [1, 2, 3]) {
      const s = await withPlanogramDraft(`rev-race-save-${n}`);
      const version = (await rowOf(s))?.version ?? 0;
      const [sent, saved] = await Promise.all([sendForReview(s.store, s.f.fixtureId, null, version, JO, null), addTee(s, 2)]);
      const rounds = await roundsOf(s.store);
      const row = await rowOf(s);
      if (sent.status === "sent") {
        // The send won: the save is refused as locked, and the round is of the draft that is there.
        expect(saved).toMatchObject({ status: "in-review" });
        expect(rounds).toMatchObject([{ state: "waiting", draftVersion: row?.version }]);
      } else {
        expect(sent).toEqual({ status: "draft-changed" });
        expect(saved).toMatchObject({ status: "saved" });
        expect(rounds).toEqual([]);
      }
    }
  }, 60_000);

  it("a send racing a publish: never leaves a waiting round on a planogram with no draft", async () => {
    for (const n of [1, 2, 3]) {
      const s = await withPlanogramDraft(`rev-race-pub-${n}`);
      const row = await rowOf(s);
      const [sent, published] = await Promise.all([
        sendForReview(s.store, s.f.fixtureId, null, row?.version ?? 0, JO, null),
        publishDraft(s.store, s.f.fixtureId, row?.version ?? 0, row?.basedOnVersion ?? null, null, SAM),
      ]);
      expect([sent.status, published.status].filter((x) => x === "sent" || x === "saved")).toHaveLength(1);
      const after = await rowOf(s);
      const waiting = (await roundsOf(s.store)).filter((r) => r.state === "waiting");
      expect(waiting.length > 0).toBe(after?.hasDraft === true);
    }
  }, 60_000);

  it("a Quick Adjust send moves the adjustment's version, so a change racing it on the old version is refused", async () => {
    const { s, draftId } = await withAdjustmentDraft("rev-race-adj");
    const draft = await adjustmentOf(s);
    expect(await sendAdjustment(s, draftId)).toMatchObject({ status: "sent", version: (draft?.version ?? 0) + 1 });
    expect((await adjustmentOf(s))?.version).toBe((draft?.version ?? 0) + 1);
    expect(await sendForReview(s.store, s.f.fixtureId, draftId, draft?.version ?? 0, JO, null)).toMatchObject({ status: "already-waiting" });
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

  it.each(["changes_requested", "withdrawn"] as const)("%s moves the draft's version, so a publish that read it before is refused and the draft stays", async (how) => {
    const s = await withPlanogramDraft(`rev-decide-then-publish-${how}`);
    await sendPlanogram(s);
    const read = await rowOf(s); // what a publisher's confirm had loaded
    const [round] = await roundsOf(s.store);
    const closed = how === "withdrawn" ? await withdrawReview(s.store, round.id, round.version, SAM) : await requestChanges(s.store, round.id, round.version, SAM, "Swap the knit");
    expect(closed).toEqual({ status: "saved" });
    expect((await rowOf(s))?.version).toBe((read?.version ?? 0) + 1);
    expect(await publishDraft(s.store, s.f.fixtureId, read?.version ?? 0, read?.basedOnVersion ?? null, null, SAM)).toEqual({ status: "draft-changed" });
    expect(await rowOf(s)).toMatchObject({ hasDraft: true, publishedVersion: 1 });
  });

  it("a publish that landed first leaves the late decision refused, with nothing moved", async () => {
    const s = await withPlanogramDraft("rev-publish-then-decide");
    await sendPlanogram(s);
    const row = await rowOf(s);
    const [round] = await roundsOf(s.store);
    expect(await publishDraft(s.store, s.f.fixtureId, row?.version ?? 0, row?.basedOnVersion ?? null, null, SAM)).toEqual({ status: "saved", number: 2 });
    const after = await rowOf(s);
    expect(await requestChanges(s.store, round.id, round.version, JO, "Too late")).toMatchObject({ status: "already-decided", state: "published", by: "Sam" });
    expect(await rowOf(s)).toEqual(after);
  });

  it("a decision racing a publish: the publish and a sent-back round never both land", async () => {
    for (const n of [1, 2, 3]) {
      const s = await withPlanogramDraft(`rev-race-decide-pub-${n}`);
      await sendPlanogram(s);
      const row = await rowOf(s);
      const [round] = await roundsOf(s.store);
      const [decided, published] = await Promise.all([
        requestChanges(s.store, round.id, round.version, JO, "Too crowded"),
        publishDraft(s.store, s.f.fixtureId, row?.version ?? 0, row?.basedOnVersion ?? null, null, SAM),
      ]);
      expect([decided.status === "saved", published.status === "saved"].filter(Boolean)).toHaveLength(1);
      const [after] = await roundsOf(s.store);
      expect(after.state).toBe(published.status === "saved" ? "published" : "changes_requested");
    }
  }, 60_000);

  it("a withdraw racing a publish: exactly one wins, and neither surfaces an error", async () => {
    for (const n of [1, 2, 3, 4]) {
      const s = await withPlanogramDraft(`rev-race-withdraw-pub-${n}`);
      await sendPlanogram(s);
      const row = await rowOf(s);
      const [round] = await roundsOf(s.store);
      const [withdrawn, published] = await Promise.all([
        withdrawReview(s.store, round.id, round.version, JO),
        publishDraft(s.store, s.f.fixtureId, row?.version ?? 0, row?.basedOnVersion ?? null, null, SAM),
      ]);
      expect([withdrawn.status === "saved", published.status === "saved"].filter(Boolean)).toHaveLength(1);
      expect(withdrawn.status === "saved" ? "ok" : withdrawn.status).toMatch(/ok|already-decided/);
      const [after] = await roundsOf(s.store);
      expect(after.state).toBe(published.status === "saved" ? "published" : "withdrawn");
    }
  }, 90_000);

  it("a Quick Adjust decision moves the adjustment's version, so a publish on the old one is refused", async () => {
    const { s, draftId } = await withAdjustmentDraft("rev-decide-adj");
    await sendAdjustment(s, draftId);
    const read = await adjustmentOf(s);
    const [round] = await roundsOf(s.store);
    expect(await withdrawReview(s.store, round.id, round.version, SAM)).toEqual({ status: "saved" });
    expect((await adjustmentOf(s))?.version).toBe((read?.version ?? 0) + 1);
    expect(await publishAdjustment(s.store, s.f.fixtureId, draftId, read?.version ?? 0, VAN)).toEqual({ status: "draft-changed" });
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
    expect(await roundsOf(s.store)).toMatchObject([{ state: "published", decidedByName: "Sam", publishedNumber: 2, draftEnded: true }]);
    expect((await roundsOf(s.store))[0].decidedAt).toBeInstanceOf(Date);
  });

  it("a direct publish ends the draft of a sent-back round, so a fresh draft shows no old note", async () => {
    const s = await withPlanogramDraft("rev-publish-direct-after-back");
    await sendPlanogram(s);
    const [round] = await roundsOf(s.store);
    await requestChanges(s.store, round.id, round.version, SAM, "Swap the knit");
    const row = await rowOf(s);
    await publishDraft(s.store, s.f.fixtureId, row?.version ?? 0, row?.basedOnVersion ?? null, null, SAM);
    expect(await roundsOf(s.store)).toMatchObject([{ state: "changes_requested", draftEnded: true }]);
    expect(await startDraft(s.store, s.f.fixtureId, (await rowOf(s))?.version ?? 0)).toEqual({ status: "saved" });
    expect(shownRound(await reviewHistory(s.store, (await rowOf(s))?.id ?? "", null), true)).toBeNull();
  });

  it("discarding a sent-back draft ends its rounds too, in the same statement", async () => {
    const s = await withPlanogramDraft("rev-discard-ends");
    await sendPlanogram(s);
    const [round] = await roundsOf(s.store);
    await requestChanges(s.store, round.id, round.version, SAM, "Swap the knit");
    expect(await discardDraft(s.store, s.f.fixtureId, (await rowOf(s))?.version ?? 0)).toEqual({ status: "saved" });
    expect(await startDraft(s.store, s.f.fixtureId, (await rowOf(s))?.version ?? 0)).toEqual({ status: "saved" });
    const history = await reviewHistory(s.store, (await rowOf(s))?.id ?? "", null);
    expect(history).toMatchObject([{ state: "changes_requested", draftEnded: true }]);
    expect(shownRound(history, true)).toBeNull();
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
    expect(await roundsOf(s.store)).toMatchObject([{ adjustmentId: draftId, state: "published", decidedByName: "Van", publishedNumber: null, draftEnded: true }]);
  });
});
