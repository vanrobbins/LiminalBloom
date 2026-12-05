// The people a schedule day may name (0.8.2 spec §5.3 step 4): store members only, checked on the server against the
// store, never trusted from the browser. Reuses the tasks member read (ids and names, no emails).

import "server-only";

import { storeMembers } from "@/lib/tasks/members";

/** The members among `userIds` as id -> name; an id that is not in the store is missing from the answer. */
export async function checkMembers(storeId: string, userIds: string[]): Promise<Map<string, string>> {
  const wanted = new Set(userIds);
  return new Map((await storeMembers(storeId)).filter((m) => wanted.has(m.userId)).map((m) => [m.userId, m.name]));
}
