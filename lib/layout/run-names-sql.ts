// The names of run-names.ts, for queries that join fixtures to frame_runs
// (left join: frameRunJoin). Server queries can't use the Layout helpers.

import { and, eq, sql } from "drizzle-orm";

import { fixtures, frameRuns } from "@/db/schema";

/** The join to put after `fixtures`. */
export const frameRunJoin = and(eq(frameRuns.storeId, fixtures.storeId), eq(frameRuns.id, fixtures.runId));

/** A rack's name: its own, or "{Run} · {position}" (shownName). */
export const rackNameSql = sql<string>`coalesce(${fixtures.name}, ${frameRuns.name} || ' · ' || (${fixtures.runIndex} + 1))`;

/** What a planogram is called: its run's name, else the fixture's (planogramName). */
export const planogramNameSql = sql<string>`coalesce(${frameRuns.name}, ${fixtures.name})`;
