// The schedule's save limit (0.8.4 spec section 6): 60 saves a minute per person, counted before the package runs.
// The app's limiter comes from lib/auth.ts, so every limit shares one backend (Upstash when its keys are set).

import "server-only";

import { limiter } from "@/lib/auth";
import { appRules } from "@liminal-bloom/services/limits";

/** Counts one save for this person. True when it is over the limit, and the package must not run. */
export async function scheduleSaveLimited(userId: string): Promise<boolean> {
  const { ok } = await limiter.limit(`schedule-save:${userId}`, appRules.scheduleSaveMinute);
  return !ok;
}
