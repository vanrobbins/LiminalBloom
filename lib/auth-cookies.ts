// The cookie copy lives in @liminal-bloom/auth; this keeps every `@/lib/auth-cookies` import working and
// supplies this app's cookie prefix.

import "server-only";

import type { BetterAuthOptions } from "better-auth";
import { applyAuthCookies as apply } from "@liminal-bloom/auth/cookies";

import { auth } from "@/lib/auth";

export async function applyAuthCookies(responseHeaders: Headers): Promise<void> {
  await apply((auth.options as BetterAuthOptions).advanced?.cookiePrefix, responseHeaders);
}
