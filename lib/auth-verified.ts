// What runs when an address is first confirmed (0.8.4 spec 4.3 and Part B §7.1): waiting invitations and waiting
// schedule shares attach to the account. One callback for Better Auth, which createAuth calls only with mail on.
// A failure in one step is logged and must not stop the other. No `server-only`: lib/auth.ts imports this.

import { attachShares } from "@liminal-bloom/scheduler/plan-shares";

import { db } from "@/db";

import { attachInvitations } from "./invitations/attach";

type Verified = { id: string; email: string };
type Step = (user: Verified) => Promise<void>;

export const verifiedSteps: Step[] = [attachInvitations, (user) => attachShares(db, user)];

export async function onEmailVerified(user: Verified, steps: Step[] = verifiedSteps): Promise<void> {
  const results = await Promise.allSettled(steps.map((step) => step(user)));
  for (const r of results) if (r.status === "rejected") console.error("onEmailVerified step failed", r.reason);
}
