// Writing "agreed" (0.8.10.5): the current terms version and the time, once. A second call finds the version already
// there and changes nothing (the time of the first agreement stays).

import "server-only";

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { and, eq, isNull, lt, or } from "drizzle-orm";

import { user } from "@/db/auth-schema";
import { db } from "@/db";

/** True when this call wrote it, false when the person had already agreed to this version. */
export async function agreeToCurrentTerms(userId: string): Promise<boolean> {
  const rows = await db
    .update(user)
    .set({ termsVersion: TERMS_VERSION, termsAcceptedAt: new Date() })
    .where(and(eq(user.id, userId), or(isNull(user.termsVersion), lt(user.termsVersion, TERMS_VERSION))))
    .returning({ id: user.id });
  return rows.length === 1;
}
