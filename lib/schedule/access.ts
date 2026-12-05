// Who may change the schedule (0.8.2 spec §5.1). Reads the person's switches from the database for this request, never a
// cookie or a client value (DECISIONS 11-11). resolveAccess falls back to the person's own store when they don't belong to
// the one asked for, so the store it settled on must be the one asked for (the mayChangeSettings precedent).

import "server-only";

import { resolveAccess } from "@/lib/access/resolve";

export async function canEditSchedule(storeId: string, userId: string): Promise<boolean> {
  const access = await resolveAccess(userId, { activeStoreId: storeId });
  return access.activeStoreId === storeId && access.switches.has("schedule.edit");
}
