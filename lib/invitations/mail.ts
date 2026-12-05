// Emailing an invitation (0.8.4 spec 4.3): sent after the invitation row exists, never inside its statement. A refusal,
// a limit or a failure never fails the invite; the result only says what happened. The same answer whether or not the
// address has an account (no enumeration). Reads lib/auth lazily: it builds the mailer and limiter this app shares.

import "server-only";

import { servicesFromEnv } from "@liminal-bloom/services/config";
import { appRules } from "@liminal-bloom/services/limit-rules";
import type { Mail } from "@liminal-bloom/services/mail";

/** true: sent. "limited": the inviter or the address is over a cap. false: mail is off or the send failed. */
export type Emailed = boolean | "limited";

/** The invitation link in the mail: the app's own origin, then the id. */
export function inviteUrl(id: string): string {
  const origin = servicesFromEnv(process.env).appOrigin ?? "http://localhost:3000";
  return `${origin.replace(/\/+$/, "")}/invite/${id}`;
}

export async function emailInvitation(inviterId: string, build: (url: string) => Mail, id: string): Promise<Emailed> {
  try {
    const { mailer, limiter } = await import("@/lib/auth");
    if (mailer.mode === "off") return false;
    if (!(await limiter.limit(`invite-mail:${inviterId}`, appRules.inviteEmailsDay)).ok) return "limited";
    const sent = await mailer.send(build(inviteUrl(id)));
    if (sent.sent) return true;
    return sent.reason === "limited" ? "limited" : false;
  } catch {
    return false;
  }
}
