// Who is signed in, for this app's pages and actions. Sign-in and verification happen on Liminal Bloom; a
// signed-out or unconfirmed visitor is sent there and back to the page they asked for.

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getAuth, getServices, liminalBloomUrl } from "./auth";

export type Session = {
  user: { id: string; name: string; email: string; emailVerified: boolean; termsVersion?: string | null };
  session: { id: string; userId: string };
};

/** The signed-in session, or null (looked up once per request: the layout and the page share it). Reads cookies, so it makes the calling route dynamic. */
export const currentSession = cache(async (): Promise<Session | null> => {
  const requestHeaders = await headers();
  // No session cookie (either name, with or without the __Secure- prefix): nothing to look up, so no database.
  if (!requestHeaders.get("cookie")?.includes("session_token=")) return null;
  const result = await getAuth().api.getSession({ headers: requestHeaders });
  return result ?? null;
});

/** The absolute schedule-app URL for `path` (SCHEDULE_APP_URL + path), or null when the app's URL is unset (previews). */
export function scheduleUrlFor(path: string): string | null {
  const origin = getServices().scheduleOrigin;
  return origin ? new URL(path, origin).toString() : null;
}

/** Liminal Bloom's page for `page`, carrying the schedule-app URL to return to (when it is known). */
export function liminalBloomLink(page: "/sign-in" | "/verify-email" | "/agree", path: string): string {
  const link = new URL(page, liminalBloomUrl());
  const next = scheduleUrlFor(path);
  if (next) link.searchParams.set("next", next);
  return link.toString();
}

/**
 * The guard every page and action starts with. Returns the session, or redirects: signed out → Liminal Bloom
 * sign-in; signed in with an unconfirmed address (mail on) → Liminal Bloom verify-email. `path` is the
 * page's own path on this app (a server component has no request URL), e.g. "/s/abc".
 */
export async function requireUser(path: string): Promise<Session> {
  const session = await currentSession();
  if (!session) redirect(liminalBloomLink("/sign-in", path));
  if (getServices().mail === "resend" && !session.user.emailVerified) redirect(liminalBloomLink("/verify-email", path));
  // 0.8.10.5: the terms are agreed to once, on Liminal Bloom, which brings the person back here.
  if (session.user.termsVersion !== TERMS_VERSION) redirect(liminalBloomLink("/agree", path));
  return session;
}
