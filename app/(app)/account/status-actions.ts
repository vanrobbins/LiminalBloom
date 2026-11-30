"use server";

// Own presence status (0.7.2b). Set from the account menu on every screen, including /welcome for a person with no
// store, so the guard is requireSignedIn, not requireAccountPerson. The person is the session's, never the browser's.

import { requireSignedIn } from "@/lib/current-member";
import { ownStatusInput, writeOwnStatus } from "@/lib/presence/status";

export async function setStatusAction(input: unknown): Promise<{ status: "saved"; statusAt: number } | { status: "invalid" }> {
  const { user } = await requireSignedIn();
  const parsed = ownStatusInput.safeParse(input);
  if (!parsed.success) return { status: "invalid" };
  const statusAt = await writeOwnStatus(user.id, parsed.data);
  return { status: "saved", statusAt };
}
