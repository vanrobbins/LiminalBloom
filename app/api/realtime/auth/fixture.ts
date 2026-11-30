// Whether a fixture is in this store, for the token route: a planogram room for a fixture that
// does not exist (or is another store's) gets no token.

import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { fixtures } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

export async function fixtureInStore(storeId: string, fixtureId: string): Promise<boolean> {
  const [rows] = await withStore(storeId, [
    db.select({ id: fixtures.id }).from(fixtures).where(and(eq(fixtures.storeId, storeId), eq(fixtures.id, fixtureId))),
  ] as const);
  return rows.length > 0;
}
