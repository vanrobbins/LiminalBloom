// The store's table faces, for reading published versions: a table is folded only (0.7.9.5 D1), and a version from
// before says otherwise, so parseSnapshot folds those entries on read. One small query, run in the caller's batch.

import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { fixtureFaces, fixtures } from "@/db/schema";

export function tableFaceQuery(storeId: string) {
  return db
    .select({ id: fixtureFaces.id })
    .from(fixtureFaces)
    .innerJoin(fixtures, and(eq(fixtures.storeId, fixtureFaces.storeId), eq(fixtures.id, fixtureFaces.fixtureId)))
    .where(and(eq(fixtureFaces.storeId, storeId), eq(fixtures.type, "table")));
}

export const tableFaceIds = (rows: readonly { id: string }[]): ReadonlySet<string> => new Set(rows.map((r) => r.id));
