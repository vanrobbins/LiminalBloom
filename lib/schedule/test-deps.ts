// Deps for the package's server tests (they live in the app: lint bars `@/` in package tests). `run` is the app's
// `withStore`, so row-level security applies, behind a spy so a test can say "no statement ran".

import { and, eq, inArray } from "drizzle-orm";
import { vi } from "vitest";

import { db } from "@/db";
import { member, user } from "@/db/auth-schema";
import { withStore } from "@/lib/db/with-store";
import type { Queries, ScheduleDeps } from "@liminal-bloom/scheduler/server";

type Over = Partial<Omit<ScheduleDeps, "run">>;

/** Deps for one store that always allow editing; `over` replaces any part. `run` and `check` are spies. */
export function testDeps(storeId: string, over: Over = {}) {
  const run = vi.fn(<Q extends Queries>(queries: Q) => withStore(storeId, queries));
  const check = vi.fn(async (ids: string[]) => {
    const rows = await db.select({ id: user.id, name: user.name }).from(member).innerJoin(user, eq(user.id, member.userId)).where(and(eq(member.organizationId, storeId), inArray(user.id, ids)));
    return new Map(rows.map((r) => [r.id, r.name]));
  });
  const deps: ScheduleDeps = { db, storeId, actorName: "Test Lead", run, canEdit: async () => true, members: { check }, ...over };
  return { deps, run, check };
}
