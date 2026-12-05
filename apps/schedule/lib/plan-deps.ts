// The scheduler package's `deps` for one person in one personal schedule (0.8.4 spec §7.2). The plan id comes from
// `planAccess`, never a request; every statement runs through `withPlan` (row-level security). Personal schedules have
// names-only people and no tasks, so `members.check` knows nobody and there are no task links.

import "server-only";

import { planAccess, type PlanRole } from "@liminal-bloom/scheduler/plans";
import type { PlanDeps } from "@liminal-bloom/scheduler/server";
import { withPlan } from "@liminal-bloom/scheduler/with-plan";

import { getDb } from "./db";

/** `role` was read for this request; `canEdit` reads it again and is true for the owner and an editor, never a viewer. */
export function planDeps(planId: string, role: PlanRole, person: { id: string; name: string }): PlanDeps {
  const db = getDb();
  return {
    db,
    planId,
    actorName: person.name,
    run: (queries) => withPlan(db, planId, queries),
    canEdit: async () => {
      // Read again on each call: a role taken away part-way through a long import stops it.
      const now = await planAccess(db, planId, person.id);
      return now === "owner" || now === "editor";
    },
    members: { check: async () => new Map() },
  };
}
