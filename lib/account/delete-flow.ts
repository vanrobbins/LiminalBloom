// The steps of Delete account once its guard has said who is asking (0.8.10.5), in the order of the store delete's: the hourly
// limit is counted first, then the typed email, the blockers (read for the words), an admin's fresh proof, the password, the
// current authenticator code when the app is on, and the delete. Mail and cookies are the action's, after commit.

import "server-only";

import { appRules } from "@liminal-bloom/services/limits";

import { limiter } from "@/lib/auth";
import { checkPassword } from "@/lib/stores/check-password";
import { needsFreshProof } from "@/lib/two-factor/fresh-proof";
import { hasAuthenticatorApp } from "@/lib/two-factor/has-second-factor";

import { accountBlockers } from "./blockers";
import { checkAuthenticatorCode } from "./check-code";
import { deleteAccount } from "./delete";
import { ACCOUNT_DELETE_TEXT as TEXT, emailMatches, hasBlockers, type DeleteAccountReply } from "./delete-rules";

export type ConfirmedAccountDelete = {
  userId: string;
  email: string;
  typedEmail: unknown;
  password: unknown;
  code?: unknown;
  headers: Headers;
};

const refused = (message: string, field?: "email" | "password" | "code"): DeleteAccountReply => ({ status: "refused", message, ...(field ? { field } : {}) });

export async function confirmedAccountDelete(c: ConfirmedAccountDelete): Promise<DeleteAccountReply> {
  if (!(await limiter.limit(`account-delete:${c.userId}`, appRules.accountDeleteHour)).ok) return refused(TEXT.tooMany);
  if (!emailMatches(c.typedEmail, c.email)) return refused(TEXT.email, "email");
  const blockers = await accountBlockers(c.userId);
  if (hasBlockers(blockers)) return { status: "blocked", blockers };
  // A stolen session of an admin must not be enough: they need a second step proved lately, as /admin asks.
  if (await needsFreshProof(c.headers, c.userId)) return refused(TEXT.verify);
  if (typeof c.password !== "string" || c.password === "") return refused(TEXT.input, "password");
  const password = await checkPassword(c.headers, c.userId, c.password);
  if (password === "locked") return refused(TEXT.locked, "password");
  if (password !== "ok") return refused(TEXT.password, "password");
  if (await hasAuthenticatorApp(c.userId)) {
    if (typeof c.code !== "string" || c.code.trim() === "") return refused(TEXT.code, "code");
    const code = await checkAuthenticatorCode(c.headers, c.userId, c.code.trim());
    if (code === "locked") return refused(TEXT.locked, "code");
    if (code !== "ok") return refused(code === "code" ? TEXT.code : TEXT.failed, "code");
  }
  const outcome = await deleteAccount({ id: c.userId, email: c.email });
  if (outcome.status !== "deleted") {
    // Something blocked it in the gap: say what, when it can be read now; else the generic "changed".
    const again = await accountBlockers(c.userId);
    return hasBlockers(again) ? { status: "blocked", blockers: again } : refused(TEXT.changed);
  }
  return { status: "deleted" };
}
