// The password step of a store delete: the same check and wrong-guess counter Account's password-gated actions use (lib/passkeys/change.ts,
// lib/password-guesses.ts), asked of the person's own session.

import "server-only";

import { APIError } from "better-auth/api";

import { auth } from "@/lib/auth";
import { claimGuess, clearWrongGuesses } from "@/lib/password-guesses";

export type PasswordCheck = "ok" | "password" | "locked" | "failed";

export async function checkPassword(requestHeaders: Headers, userId: string, password: string): Promise<PasswordCheck> {
  if (!(await claimGuess(userId))) return "locked";
  try {
    await auth.api.verifyPassword({ body: { password }, headers: requestHeaders });
  } catch (error) {
    return error instanceof APIError && (error.body as { code?: string } | undefined)?.code === "INVALID_PASSWORD" ? "password" : "failed";
  }
  await clearWrongGuesses(userId);
  return "ok";
}
