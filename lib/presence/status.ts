// A person's own presence status (0.7.2b): Online, Away or Do not disturb plus a short text, and when they were last
// seen. A missing row means online, no text, never seen. account_settings has no grant for the store role, so this
// runs as the table owner with the user id filtered by hand (DECISIONS 11-12).

import "server-only";

import { eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { accountSettings } from "@/db/schema";

export const STATUS_TEXT_MAX = 60;

// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;

export const ownStatusInput = z.object({
  status: z.enum(["online", "away", "dnd"]),
  statusText: z
    .string()
    .nullish()
    .transform((t) => (t ?? "").replace(CONTROL_CHARS, " ").trim())
    .pipe(z.string().max(STATUS_TEXT_MAX))
    .transform((t) => (t === "" ? null : t)),
});

/** `statusAt`: ms epoch of when the status was saved, where the server knows it (a person with no row has none). */
export type OwnStatus = { status: "online" | "away" | "dnd"; statusText: string | null; statusAt?: number };

export async function readOwnStatus(userId: string): Promise<OwnStatus> {
  const [row] = await db
    .select({ status: accountSettings.status, statusText: accountSettings.statusText, updatedAt: accountSettings.updatedAt })
    .from(accountSettings)
    .where(eq(accountSettings.userId, userId));
  if (!row) return { status: "online", statusText: null };
  return { status: row.status as OwnStatus["status"], statusText: row.statusText, statusAt: row.updatedAt.getTime() };
}

/** Saves the status and returns the saved row's `updated_at` (ms epoch): the server's clock, which every tab uses as `statusAt`. */
export async function writeOwnStatus(userId: string, own: OwnStatus): Promise<number> {
  const [row] = await db
    .insert(accountSettings)
    .values({ userId, status: own.status, statusText: own.statusText })
    .onConflictDoUpdate({
      target: accountSettings.userId,
      set: { status: own.status, statusText: own.statusText, updatedAt: new Date() },
    })
    .returning({ updatedAt: accountSettings.updatedAt });
  return row.updatedAt.getTime();
}

/** When each of these people was last seen. People never seen are left out. */
export async function readLastSeen(userIds: string[]): Promise<Map<string, Date>> {
  const seen = new Map<string, Date>();
  if (userIds.length === 0) return seen;
  const rows = await db
    .select({ userId: accountSettings.userId, lastSeenAt: accountSettings.lastSeenAt })
    .from(accountSettings)
    .where(inArray(accountSettings.userId, userIds));
  for (const r of rows) if (r.lastSeenAt) seen.set(r.userId, r.lastSeenAt);
  return seen;
}
