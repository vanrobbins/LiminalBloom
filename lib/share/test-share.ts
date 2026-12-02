// Setup for the share DB tests, written as the owner (the caps live in makeShareLink's statement, so raw rows may exceed them).

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { planogramShareLinks, planograms } from "@/db/schema";
import { loadPlanogram } from "@/lib/planograms/queries";
import { publishedPlanogram } from "@/lib/planograms/test-adjust-flow";
import { addFixture, rawPlanogram } from "@/lib/planograms/test-planograms";

import { hashToken, makeToken } from "./token";

/** A store with one published planogram (Version 1), and that planogram's id. */
export async function publishedWithId(label: string) {
  const s = await publishedPlanogram(label);
  const planogramId = (await loadPlanogram(s.store, s.f.fixtureId)).row?.id ?? "";
  return { ...s, planogramId };
}

/** A planogram in the store with no published version. */
export async function unpublishedPlanogram(store: string): Promise<string> {
  const { fixtureId } = await addFixture(store, { name: "Rack 3" });
  return rawPlanogram(store, fixtureId);
}

/** A second planogram in the store that counts as published (the caps only look at `published_version`). */
export async function secondPublished(store: string): Promise<string> {
  const id = await unpublishedPlanogram(store);
  await db.update(planograms).set({ publishedVersion: 1 }).where(eq(planograms.id, id));
  return id;
}

const day = 86_400_000;

/** A link row as the owner; returns its secret and id. Defaults to active for 7 days. */
export async function seedLink(store: string, planogramId: string, over: Partial<typeof planogramShareLinks.$inferInsert> = {}) {
  const token = makeToken();
  const [row] = await db
    .insert(planogramShareLinks)
    .values({ storeId: store, planogramId, tokenHash: hashToken(token), createdByName: "Jo", expiresAt: new Date(Date.now() + 7 * day), ...over })
    .returning({ id: planogramShareLinks.id });
  return { token, id: row.id };
}

/** An ended link: made `madeDaysAgo`, expired `endedDaysAgo`. */
export const endedLink = (store: string, planogramId: string, madeDaysAgo: number, endedDaysAgo: number) =>
  seedLink(store, planogramId, { createdAt: new Date(Date.now() - madeDaysAgo * day), expiresAt: new Date(Date.now() - endedDaysAgo * day) });
