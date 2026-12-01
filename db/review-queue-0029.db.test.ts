// Migration 0029 against the dev database: the review rounds table (0.7.5 spec §3). The one-open-round indexes,
// the checks, row-level security, the missing delete grant and the cascades. Postgres is the thing under test.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramAdjustments, planogramReviews, planograms } from "@/db/schema";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { addAdjustment, storeWithPlanogram, type AdjustSetup } from "@/lib/planograms/test-adjustments";
import { dropStores } from "@/lib/products/test-stores";

afterAll(dropStores);

const round = (s: AdjustSetup, over: Partial<typeof planogramReviews.$inferInsert> = {}) => ({
  storeId: s.store,
  planogramId: s.planogramId,
  draftVersion: 1,
  sentByName: "Sam",
  ...over,
});
const send = async (s: AdjustSetup, over: Partial<typeof planogramReviews.$inferInsert> = {}) =>
  (await db.insert(planogramReviews).values(round(s, over)).returning({ id: planogramReviews.id }))[0].id;
const closed = { state: "changes_requested" as const, decidedAt: new Date(), decidedByName: "Jo", decidedNote: "Move the jeans left" };

describe("one open round per draft", () => {
  it("refuses a second waiting round for the same planogram draft", async () => {
    const s = await storeWithPlanogram("rq-unique");
    await send(s);
    expect(await dbRefusal(send(s))).toMatch(/"planogram_reviews_one_waiting_planogram"/);
  });

  it("refuses a second waiting round for the same adjustment", async () => {
    const s = await storeWithPlanogram("rq-unique-adj");
    const adjustmentId = await addAdjustment(s);
    await send(s, { adjustmentId });
    expect(await dbRefusal(send(s, { adjustmentId }))).toMatch(/"planogram_reviews_one_waiting_adjustment"/);
  });

  it("lets a waiting round on an adjustment and one on the planogram coexist", async () => {
    const s = await storeWithPlanogram("rq-coexist");
    await send(s);
    await send(s, { adjustmentId: await addAdjustment(s) });
  });

  it("frees the slot once the round is closed, and keeps the closed rows", async () => {
    const s = await storeWithPlanogram("rq-free");
    const first = await send(s);
    await db.update(planogramReviews).set(closed).where(eq(planogramReviews.id, first));
    await send(s);
    expect(await db.select().from(planogramReviews).where(eq(planogramReviews.planogramId, s.planogramId))).toHaveLength(2);
  });
});

describe("checks", () => {
  it("refuses a waiting row with a decision time, and a decided row without one", async () => {
    const s = await storeWithPlanogram("rq-decided");
    const check = /"planogram_reviews_decided_at"/;
    expect(await dbRefusal(send(s, { decidedAt: new Date() }))).toMatch(check);
    expect(await dbRefusal(send(s, { state: "withdrawn" }))).toMatch(check);
    await send(s, { state: "withdrawn", decidedAt: new Date() });
  });

  it("ties ended_reason to the ended state, and only to new_version", async () => {
    const s = await storeWithPlanogram("rq-ended");
    const ended = { state: "ended" as const, decidedAt: new Date() };
    expect(await dbRefusal(send(s, ended))).toMatch(/"planogram_reviews_ended_reason"/);
    expect(await dbRefusal(send(s, { endedReason: "new_version" }))).toMatch(/"planogram_reviews_ended_reason"/);
    expect(await dbRefusal(send(s, { ...ended, endedReason: "bored" }))).toMatch(/"planogram_reviews_ended_reason_known"/);
    await send(s, { ...ended, endedReason: "new_version" });
  });

  it("caps notes at 300 characters and requires a note when changes are requested", async () => {
    const s = await storeWithPlanogram("rq-notes");
    expect(await dbRefusal(send(s, { sentNote: "x".repeat(301) }))).toMatch(/"planogram_reviews_sent_note"/);
    expect(await dbRefusal(send(s, { ...closed, decidedNote: "x".repeat(301) }))).toMatch(/"planogram_reviews_decided_note"/);
    expect(await dbRefusal(send(s, { ...closed, decidedNote: null }))).toMatch(/"planogram_reviews_changes_note"/);
    await send(s, { sentNote: "x".repeat(300), ...closed, decidedNote: "y".repeat(300) });
  });

  it("refuses a planogram or adjustment from another store", async () => {
    const s = await storeWithPlanogram("rq-fk");
    const other = await storeWithPlanogram("rq-fk-other");
    expect(await dbRefusal(send(s, { planogramId: other.planogramId }))).toMatch(/"planogram_reviews_planogram_fk"/);
    expect(await dbRefusal(send(s, { adjustmentId: await addAdjustment(other) }))).toMatch(/"planogram_reviews_adjustment_fk"/);
  });
});

describe("row-level security and grants", () => {
  it("shows a store its own rounds only, and refuses writing another store's", async () => {
    const a = await storeWithPlanogram("rq-rls-a");
    const b = await storeWithPlanogram("rq-rls-b");
    await send(a);
    await send(b);
    const [rows] = await withStore(a.store, [db.select().from(planogramReviews)]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.storeId === a.store)).toBe(true);
    expect(await dbRefusal(withStore(a.store, [db.insert(planogramReviews).values(round(b))]))).toMatch(/row-level security/);
  });

  it("lets a store write and update its own rounds, and leaves another store's alone", async () => {
    const a = await storeWithPlanogram("rq-rls-wa");
    const b = await storeWithPlanogram("rq-rls-wb");
    const idB = await send(b);
    const idA = crypto.randomUUID();
    await withStore(a.store, [
      db.insert(planogramReviews).values(round(a, { id: idA })),
      db.update(planogramReviews).set(closed).where(eq(planogramReviews.id, idA)),
      db.update(planogramReviews).set(closed).where(eq(planogramReviews.id, idB)),
    ]);
    expect((await db.select().from(planogramReviews).where(eq(planogramReviews.id, idA)))[0].state).toBe("changes_requested");
    expect((await db.select().from(planogramReviews).where(eq(planogramReviews.id, idB)))[0].state).toBe("waiting");
  });

  it("gives app_store_user no delete", async () => {
    const s = await storeWithPlanogram("rq-nodelete");
    await send(s);
    expect(await dbRefusal(withStore(s.store, [db.delete(planogramReviews)]))).toMatch(/permission denied for table planogram_reviews/);
  });
});

describe("cascades", () => {
  it("takes an adjustment's rounds with it, and leaves the planogram's", async () => {
    const s = await storeWithPlanogram("rq-cascade-adj");
    const adjustmentId = await addAdjustment(s);
    await send(s, { adjustmentId });
    await send(s);
    await db.delete(planogramAdjustments).where(eq(planogramAdjustments.id, adjustmentId));
    const rows = await db.select().from(planogramReviews).where(eq(planogramReviews.planogramId, s.planogramId));
    expect(rows.map((r) => r.adjustmentId)).toEqual([null]);
  });

  it("takes every round of a planogram with it", async () => {
    const s = await storeWithPlanogram("rq-cascade-plan");
    await send(s);
    await send(s, { adjustmentId: await addAdjustment(s) });
    await db.delete(planograms).where(eq(planograms.id, s.planogramId));
    expect(await db.select().from(planogramReviews).where(eq(planogramReviews.storeId, s.store))).toEqual([]);
  });
});
