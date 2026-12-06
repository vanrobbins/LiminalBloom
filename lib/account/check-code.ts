// The authenticator-code step of Delete account (and any later action that wants one): the same wrong-guess counter the admin
// step-up and Turn off use (lib/admin/two-factor-guesses.ts), asked of the person's own session. The code is counted first, so
// a typo spends a try; a right code clears the count.

import "server-only";

import { APIError } from "better-auth/api";

import { claimCodeGuess, clearWrongCodes } from "@/lib/admin/two-factor-guesses";
import { auth } from "@/lib/auth";

export type CodeCheck = "ok" | "code" | "locked" | "failed";

export async function checkAuthenticatorCode(requestHeaders: Headers, userId: string, code: string): Promise<CodeCheck> {
  if (!(await claimCodeGuess(userId))) return "locked";
  try {
    await auth.api.verifyTOTP({ body: { code }, headers: requestHeaders });
  } catch (error) {
    return error instanceof APIError && (error.body as { code?: string } | undefined)?.code === "INVALID_CODE" ? "code" : "failed";
  }
  await clearWrongCodes(userId).catch((error: unknown) => console.error("account delete: code counter not cleared", error));
  return "ok";
}
