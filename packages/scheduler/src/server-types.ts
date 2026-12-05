// What the server functions are given and what they answer (spec §3, §5.3). Types only.

import type { SQLWrapper } from "drizzle-orm";
import type { BatchItem, BatchResponse } from "drizzle-orm/batch";

import type { Db } from "@liminal-bloom/db";

import type { Category, Day, Link } from "./model";

export type Queries = readonly [BatchItem<"pg">, ...BatchItem<"pg">[]];

/** Runs queries as one batch scoped to the store or plan (the app passes `withStore` / `withPlan`, so row-level security applies). */
export type Run = <Q extends Queries>(queries: Q) => Promise<BatchResponse<Q>>;

/** What a server function is given, whoever owns the day. The owner id comes from the session, never the browser. */
type DepsBase = {
  /** Builds queries only; nothing runs except through `run`. */
  db: Db;
  /** Copied into `created_by_name` of a new day. */
  actorName: string;
  run: Run;
  /** The first line of every write: read from the database in the same request. */
  canEdit: () => Promise<boolean>;
  members: {
    /** The store members among these user ids, as id -> name. A missing id is not a member. */
    check: (userIds: string[]) => Promise<Map<string, string>>;
  };
  /** Task links, when the app has tasks. Without it the Tasks section is hidden and saves carry no link changes. */
  links?: {
    /** Rows `{ scheduleId, blockId, taskId }` for the days `scheduleIds` selects (a subquery). */
    select: (scheduleIds: SQLWrapper) => BatchItem<"pg">;
    /** True when every task is in this store and not complete. */
    check: (taskIds: string[]) => Promise<boolean>;
    /** Removes, then adds. */
    statements: (adds: Link[], removes: Link[]) => BatchItem<"pg">[];
  };
};

/** A store's deps (0.8.2): `storeId` stays required so every store caller compiles unchanged. */
export type ScheduleDeps = DepsBase & { storeId: string; planId?: undefined };
/** A personal plan's deps (0.8.4): `planId` instead of `storeId`. */
export type PlanDeps = DepsBase & { planId: string; storeId?: undefined };
/** The package's server functions take either. */
export type ScopedDeps = ScheduleDeps | PlanDeps;

export type SaveResult =
  | { ok: true; version: number }
  | { ok: false; reason: "forbidden" | "gone" }
  /** Too many saves for this person (the app's limit, before the package runs): the editor retries later. */
  | { ok: false; reason: "limited" }
  | { ok: false; reason: "conflict"; day: Day }
  | { ok: false; reason: "invalid"; issues: string[] }
  | { ok: false; reason: "refused"; message: string };

export type CreateResult =
  | { ok: true; dayId: string; version: number }
  | { ok: false; reason: "forbidden" | "gone" }
  | { ok: false; reason: "exists"; dayId: string }
  | { ok: false; reason: "invalid" | "refused"; message: string };

export type DeleteResult = { ok: true } | { ok: false; reason: "forbidden" | "gone" | "limited" } | { ok: false; reason: "conflict"; day: Day | null };

export type CategoriesResult =
  | { ok: true; categories: Category[] }
  | { ok: false; reason: "forbidden" }
  | { ok: false; reason: "conflict"; categories: Category[] }
  | { ok: false; reason: "invalid" | "refused"; message: string };
