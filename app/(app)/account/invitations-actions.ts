"use server";

// The in-app invitations switch (0.7.2a). It lives on Account and on /welcome, and a person with no store (who is sent
// from Account to /welcome) must still be able to turn it back on, so the guard is requireSignedIn, not
// requireAccountPerson (which redirects no-store). The person is the session's, never the browser's.

import { z } from "zod";

import { requireSignedIn } from "@/lib/current-member";
import { setInAppInvitations } from "@/lib/invitations/settings";

export async function setInAppInvitationsAction(on: unknown): Promise<{ status: "saved" | "signed-out" | "invalid" }> {
  const { user } = await requireSignedIn();
  const parsed = z.boolean().safeParse(on);
  if (!parsed.success) return { status: "invalid" };
  await setInAppInvitations(user.id, parsed.data);
  return { status: "saved" };
}
