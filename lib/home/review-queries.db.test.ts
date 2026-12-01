// Home's review reads against the dev database (0.7.5 spec §5.3): the publishers' queue (oldest first, five at most, this
// store's only) and "Your drafts" (only the viewer's own rounds, with `resent` said for each).

import { randomUUID } from "node:crypto";

import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { planograms, planogramReviews } from "@/db/schema";
import { loadPlanogram } from "@/lib/planograms/queries";
import { openDraft, publishedPlanogram } from "@/lib/planograms/test-adjust-flow";
import { addFixture } from "@/lib/planograms/test-planograms";
import { dropStores, makeStore } from "@/lib/products/test-stores";

import { homeReads, REVIEW_SHOWN } from "./queries";

const users: string[] = [];
afterAll(async () => {
  await dropStores();
  if (users.length) await db.delete(user).where(inArray(user.id, users));
});

const NOW = new Date("2026-12-01T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

async function makeUser(label: string): Promise<string> {
  const id = `test_${label}_${randomUUID().slice(0, 8)}`;
  await db.insert(user).values({ id, name: label, email: `${id}@example.com` });
  users.push(id);
  return id;
}

type Round = { draftEnded?: boolean; sentBy?: string | null; sentByName?: string; adjustmentId?: string | null; state?: "waiting" | "changes_requested"; createdAt: Date; decidedAt?: Date; decidedByName?: string };
async function round(store: string, planogramId: string, r: Round): Promise<string> {
  const state = r.state ?? "waiting";
  const [row] = await db
    .insert(planogramReviews)
    .values({ storeId: store, planogramId, adjustmentId: r.adjustmentId ?? null, state, draftEnded: r.draftEnded ?? false, draftVersion: 1, sentBy: r.sentBy ?? null, sentByName: r.sentByName ?? "Jo", createdAt: r.createdAt, decidedAt: state === "waiting" ? null : (r.decidedAt ?? r.createdAt), decidedByName: state === "waiting" ? null : (r.decidedByName ?? "Sam"), decidedNote: state === "waiting" ? null : "Swap it" })
    .returning({ id: planogramReviews.id });
  return row.id;
}

/** A fixture with a planogram row only (no published version), named for the queue. */
async function bare(store: string, name: string): Promise<{ fixtureId: string; planogramId: string }> {
  const { fixtureId } = await addFixture(store, { name });
  const [p] = await db.insert(planograms).values({ id: randomUUID(), storeId: store, fixtureId }).returning({ id: planograms.id });
  return { fixtureId, planogramId: p.id };
}

describe("homeReads waiting (publishers' queue)", () => {
  it("is null unless asked, and empty for a store with nothing waiting", async () => {
    const store = await makeStore("hq-none");
    expect((await homeReads(store)).waiting).toBeNull();
    expect((await homeReads(store, { soldOut: false, review: true })).waiting).toEqual({ rows: [], total: 0 });
  });

  it("lists the oldest first, five at most with the whole count, and never another store's", async () => {
    const store = await makeStore("hq-list");
    const other = await makeStore("hq-list-other");
    for (let i = 0; i < 7; i++) await round(store, (await bare(store, `Rack ${i}`)).planogramId, { createdAt: daysAgo(10 - i), sentByName: `Jo ${i}` });
    await round(other, (await bare(other, "Secret rack")).planogramId, { createdAt: daysAgo(30) });
    const { waiting } = await homeReads(store, { soldOut: false, review: true });
    expect(waiting?.total).toBe(7);
    expect(waiting?.rows).toHaveLength(REVIEW_SHOWN);
    expect(waiting?.rows.map((r) => [r.fixtureName, r.kind, r.sentByName])).toEqual([0, 1, 2, 3, 4].map((i) => [`Rack ${i}`, "planogram", `Jo ${i}`]));
    expect((await homeReads(other, { soldOut: false, review: true })).waiting?.rows.map((r) => r.fixtureName)).toEqual(["Secret rack"]);
  });

  it("tells a Quick Adjust round from a planogram one", async () => {
    const s = await publishedPlanogram("hq-kind", true);
    const planogramId = (await loadPlanogram(s.store, s.f.fixtureId)).row?.id ?? "";
    await round(s.store, planogramId, { createdAt: daysAgo(2), adjustmentId: (await openDraft(s)).id });
    expect((await homeReads(s.store, { soldOut: false, review: true })).waiting?.rows.map((r) => r.kind)).toEqual(["adjustment"]);
  });
});

describe("homeReads ownRounds (Your drafts)", () => {
  it("is null unless asked", async () => {
    expect((await homeReads(await makeStore("hd-none"))).ownRounds).toBeNull();
  });

  it("reads only the viewer's own rounds, flags the ones sent again, and skips old and closed ones", async () => {
    const s = await publishedPlanogram("hd-own", true);
    const planogramId = (await loadPlanogram(s.store, s.f.fixtureId)).row?.id ?? "";
    const adjustmentId = (await openDraft(s)).id;
    const [ann, bob] = [await makeUser("ann"), await makeUser("bob")];
    // Ann's planogram round came back, then Bob sent the same draft again: Ann's is resent.
    const first = await round(s.store, planogramId, { sentBy: ann, createdAt: daysAgo(5), state: "changes_requested", decidedAt: daysAgo(4) });
    const bobs = await round(s.store, planogramId, { sentBy: bob, createdAt: daysAgo(1) });
    // Ann's Quick Adjust round came back and nobody sent it again.
    const quick = await round(s.store, planogramId, { sentBy: ann, adjustmentId, createdAt: daysAgo(3), state: "changes_requested", decidedAt: daysAgo(2) });
    // Decided long ago: outside the window, never read.
    await round(s.store, (await bare(s.store, "Old rack")).planogramId, { sentBy: ann, createdAt: daysAgo(25), state: "changes_requested", decidedAt: daysAgo(20) });

    const mine = (await homeReads(s.store, { soldOut: false, ownRoundsOf: ann, now: NOW })).ownRounds;
    expect(mine?.map((r) => [r.id, r.kind, r.state, r.resent])).toEqual([
      [quick, "adjustment", "changes_requested", false],
      [first, "planogram", "changes_requested", true],
    ]);
    expect(mine?.[0]).toMatchObject({ fixtureId: s.f.fixtureId, decidedByName: "Sam" });
    // Bob sees his own and nothing of Ann's; a stranger sees nothing.
    expect((await homeReads(s.store, { soldOut: false, ownRoundsOf: bob, now: NOW })).ownRounds?.map((r) => [r.id, r.state, r.resent])).toEqual([[bobs, "waiting", false]]);
    expect((await homeReads(s.store, { soldOut: false, ownRoundsOf: await makeUser("cy"), now: NOW })).ownRounds).toEqual([]);
  });

  it("drops a sent-back round whose draft was published or discarded", async () => {
    const store = await makeStore("hd-ended");
    const ann = await makeUser("ann3");
    const { planogramId } = await bare(store, "Ended rack");
    await round(store, planogramId, { sentBy: ann, createdAt: daysAgo(3), state: "changes_requested", decidedAt: daysAgo(2), draftEnded: true });
    expect((await homeReads(store, { soldOut: false, ownRoundsOf: ann, now: NOW })).ownRounds).toEqual([]);
  });

  it("never reaches another store's rounds", async () => {
    const store = await makeStore("hd-scope");
    const other = await makeStore("hd-scope-other");
    const ann = await makeUser("ann2");
    await round(other, (await bare(other, "Their rack")).planogramId, { sentBy: ann, createdAt: daysAgo(1) });
    expect((await homeReads(store, { soldOut: false, ownRoundsOf: ann, now: NOW })).ownRounds).toEqual([]);
    expect((await homeReads(other, { soldOut: false, ownRoundsOf: ann, now: NOW })).ownRounds).toHaveLength(1);
  });
});
