// Marking a task complete (0.8.1 spec §4.3). One store-scoped batch, which is one transaction; a Neon HTTP batch has no
// read between statements, so the steps are guarded single statements and the words for a refusal come from a re-read:
//   1. the planogram (or Quick Adjust) row is written first, and writing it is the lock: a full publish writes the same
//      row, so one of the two commits first and the other sees it. Only the three floor-set columns change (never
//      `planograms.version`, placements or snapshots).
//   2. the task row, only while it is still open, still linked as read, and the actor is its assignee or manages tasks.
// A guard that matches nothing raises and the whole batch rolls back: no mark without a completed task, and no
// completed task without its mark.

import "server-only";

import type { BatchItem } from "drizzle-orm/batch";
import { and, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { planogramAdjustments, planograms, tasks } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { conflictLabel } from "@/lib/layout/save";
import { guarded } from "@/lib/products/write";

import { memberName } from "./members";
import { taskQuery } from "./rows";
import type { TaskActor } from "./types";
import { ownOrManage, refused } from "./write";
import { nothingPublished, publishedSince, TASK_WORDS } from "./words";

export type CompleteOutcome = { status: "saved" } | { status: "already" } | { status: "refused"; message: string };

async function readTask(storeId: string, id: string): Promise<(Awaited<ReturnType<typeof taskQuery>>[number]) | null> {
  const [[row]] = await withStore(storeId, [taskQuery(and(eq(tasks.storeId, storeId), eq(tasks.id, id)))]);
  return row ?? null;
}

type Read = NonNullable<Awaited<ReturnType<typeof readTask>>>;

/** What stops this completion, in words, or null when nothing the read shows does. */
function blocker(row: Read, actor: TaskActor, expectedPublished: number | null): CompleteOutcome | null {
  if (!actor.manages && row.assigneeId !== actor.id) return refused(TASK_WORDS.notYours);
  if (row.state === "complete") return { status: "already" };
  if (row.planogramId === null) return null;
  if (row.adjustmentId !== null) {
    if (row.adjustmentState === null) return refused(TASK_WORDS.stale);
    if (row.adjustmentState === "draft") return refused(TASK_WORDS.adjustmentDraft);
    if (row.adjustmentState === "ended") return refused(TASK_WORDS.adjustmentEnded);
    return null;
  }
  if (row.published === null) return refused(nothingPublished(row.fixtureName ?? "this planogram"));
  // The dialog named a version; a newer publish since then is not marked unseen.
  return expectedPublished !== null && row.published !== expectedPublished ? refused(publishedSince(row.published)) : null;
}

/** `expectedPublished` is the version the dialog showed (null when it named none); the mark is guarded by it. */
export async function completeTask(storeId: string, actor: TaskActor, id: string, expectedPublished: number | null = null): Promise<CompleteOutcome> {
  const read = await readTask(storeId, id);
  if (!read) return refused(TASK_WORDS.gone);
  // A former member reaching the store by a company role is not the assignee in any sense that counts.
  if (!actor.manages && (await memberName(storeId, actor.id)) === null) return refused(TASK_WORDS.notYours);
  const early = blocker(read, actor, expectedPublished);
  if (early) return early;

  const now = new Date();
  const link = (col: typeof tasks.planogramId | typeof tasks.adjustmentId, value: string | null) => (value === null ? isNull(col) : eq(col, value));
  const mark: BatchItem<"pg">[] =
    read.planogramId === null
      ? []
      : read.adjustmentId !== null
        ? [
            guarded(
              db
                .update(planogramAdjustments)
                .set({ floorSetAt: now, floorSetByName: actor.name })
                .where(and(eq(planogramAdjustments.storeId, storeId), eq(planogramAdjustments.id, read.adjustmentId), eq(planogramAdjustments.state, "published")))
                .returning({ id: planogramAdjustments.id }),
              "adjustment",
            ),
          ]
        : [
            guarded(
              db
                .update(planograms)
                .set({ floorSetVersion: sql`${planograms.publishedVersion}`, floorSetAt: now, floorSetByName: actor.name })
                .where(and(eq(planograms.storeId, storeId), eq(planograms.id, read.planogramId), expectedPublished === null ? isNotNull(planograms.publishedVersion) : eq(planograms.publishedVersion, expectedPublished)))
                .returning({ id: planograms.id }),
              "planogram",
            ),
          ];
  // A linked planogram task records the number it marked: read back from the row this batch has just written.
  const setVersion =
    read.planogramId !== null && read.adjustmentId === null
      ? sql<number | null>`(select ${planograms.floorSetVersion} from ${planograms} where ${planograms.storeId} = ${storeId} and ${planograms.id} = ${read.planogramId})`
      : null;
  try {
    const task = guarded(
        db
          .update(tasks)
          .set({ state: "complete", completedAt: now, completedBy: actor.id, completedByName: actor.name, setVersion, version: sql`${tasks.version} + 1`, updatedAt: now })
          .where(and(eq(tasks.storeId, storeId), eq(tasks.id, id), ne(tasks.state, "complete"), ownOrManage(actor), link(tasks.planogramId, read.planogramId), link(tasks.adjustmentId, read.adjustmentId)))
          .returning({ id: tasks.id }),
        "task",
      );
    // The mark comes first: it is the row lock, and the task row reads the number it wrote.
    await withStore(storeId, [...mark, task] as unknown as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
  } catch (error) {
    if (conflictLabel(error) === null) throw error;
    // Someone got there first, or the link moved under us: say which, from the row as it is now.
    const now = await readTask(storeId, id);
    if (!now) return refused(TASK_WORDS.gone);
    return blocker(now, actor, expectedPublished) ?? refused(TASK_WORDS.stale);
  }
  return { status: "saved" };
}

