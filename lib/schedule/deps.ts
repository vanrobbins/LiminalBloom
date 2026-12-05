// The package's `deps` for one person in one store (0.8.2 spec §3, §5.1). Both ids come from the session, never a request.
// Every statement runs through withStore (row-level security), and `canEdit` reads the person's switches from the database.

import "server-only";

import { db } from "@/db";
import { withStore } from "@/lib/db/with-store";
import type { ScheduleDeps } from "@liminal-bloom/scheduler/server";

import { canEditSchedule } from "./access";
import { checkMembers } from "./members";
import { scheduleLinks } from "./task-source";

export function scheduleDeps(storeId: string, person: { id: string; name: string }): ScheduleDeps {
  return {
    db,
    storeId,
    actorName: person.name,
    run: (queries) => withStore(storeId, queries),
    canEdit: () => canEditSchedule(storeId, person.id),
    members: { check: (userIds) => checkMembers(storeId, userIds) },
    links: scheduleLinks(storeId),
  };
}
