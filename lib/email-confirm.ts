// Whether an account must confirm its email before it is used (0.8.4 spec 3.1 and 4.1): only in `resend` mode.
// The outbox (e2e) and `off` leave every account usable, so sign-up there signs in as before.
// Read from the environment on its own, not from lib/auth.ts, so the guards stay light to import.

import { servicesFromEnv } from "@liminal-bloom/services/config";

let required: boolean | undefined;

export function confirmationRequired(): boolean {
  required ??= servicesFromEnv(process.env).mail === "resend";
  return required;
}

/** True for a session's user whose address is not confirmed while confirmation is required. */
export function isUnconfirmed(user: { emailVerified?: boolean | null }): boolean {
  return confirmationRequired() && !user.emailVerified;
}
