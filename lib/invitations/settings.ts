// A person's in-app invitation switch (0.7.2a). Off = invitations are not listed for them in the app
// (lib/invitations/for-me.ts); the emailed link still works. A missing row means on. account_settings has no
// grant for the store role, so this runs as the table owner with the user id filtered by hand (DECISIONS 11-12).

import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { accountSettings } from "@/db/schema";

export async function inAppInvitationsOn(userId: string): Promise<boolean> {
  const [row] = await db.select({ on: accountSettings.inAppInvitations }).from(accountSettings).where(eq(accountSettings.userId, userId));
  return row?.on ?? true;
}

export async function setInAppInvitations(userId: string, on: boolean): Promise<void> {
  await db
    .insert(accountSettings)
    .values({ userId, inAppInvitations: on })
    .onConflictDoUpdate({ target: accountSettings.userId, set: { inAppInvitations: on, updatedAt: new Date() } });
}
