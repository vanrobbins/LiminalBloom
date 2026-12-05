// Attach the shares waiting for the signed-in person's address. Sharing never attaches (so the owner's list cannot show
// whether an account exists); a confirmed account picks its shares up here, on the list and on a schedule's page. One
// statement, and none at all for an unconfirmed address.

import "server-only";

import { attachShares } from "@liminal-bloom/scheduler/plan-shares";

import { getDb } from "./db";

export async function attachWaitingShares(user: { id: string; emailVerified: boolean }): Promise<void> {
  if (user.emailVerified) await attachShares(getDb(), user);
}
