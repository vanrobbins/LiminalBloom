// The invitations to show a signed-in person in the app (0.7.2a): the store and company invitations that were
// sent to the account that had their email at send (`invitee_id`) and that they could accept right now. "Right
// now" is not re-derived here: each candidate goes through lookInvitation (which falls back to company
// invitations), so there is one source of truth for "ready", and a test checks the two agree. Empty when the
// person has switched in-app invitations off (lib/invitations/settings.ts).
//
// The ids go only to their own invitee: they are the secret of the link (spec 0.7 4.9), and the accepted risk
// is that email is unverified until 0.8.4, so the account that held the address at send is trusted with them
// (DECISIONS 11-29). Runs as the table owner; nothing here is scoped by the store role.

import "server-only";

import { and, desc, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import { invitation, user } from "@/db/auth-schema";
import { companyInvitations } from "@/db/schema";
import { lookInvitation, type Viewer } from "@/lib/access/invitation-look";

import { inAppInvitationsOn } from "./settings";

export type InvitationForMe = {
  id: string;
  kind: "store" | "company";
  placeName: string;
  roleName: string;
  inviterName: string | null;
  /** ISO text, so it crosses into client components. */
  expiresAt: string;
};

const MAX_SHOWN = 20;
/** Candidates read per kind before the look drops the ones that are not ready, so a pile of dead rows cannot hide a live older one. */
const MAX_CANDIDATES = 60;

/** Newest first, at most 20. */
export async function invitationsForMe(person: Viewer, now: Date = new Date()): Promise<InvitationForMe[]> {
  if (!(await inAppInvitationsOn(person.id))) return [];

  const [stores, cos] = await Promise.all([
    db
      .select({ id: invitation.id, createdAt: invitation.createdAt, expiresAt: invitation.expiresAt, inviterName: user.name })
      .from(invitation)
      .leftJoin(user, eq(user.id, invitation.inviterId))
      .where(and(eq(invitation.inviteeId, person.id), eq(invitation.status, "pending"), gt(invitation.expiresAt, now)))
      .orderBy(desc(invitation.createdAt))
      .limit(MAX_CANDIDATES),
    db
      .select({ id: companyInvitations.id, createdAt: companyInvitations.createdAt, expiresAt: companyInvitations.expiresAt, inviterName: user.name })
      .from(companyInvitations)
      .leftJoin(user, eq(user.id, companyInvitations.inviterId))
      .where(and(eq(companyInvitations.inviteeId, person.id), eq(companyInvitations.status, "pending"), gt(companyInvitations.expiresAt, now)))
      .orderBy(desc(companyInvitations.createdAt))
      .limit(MAX_CANDIDATES),
  ]);
  const candidates = [
    ...stores.map((r) => ({ ...r, kind: "store" as const })),
    ...cos.map((r) => ({ ...r, kind: "company" as const })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, MAX_CANDIDATES);

  const looks = await Promise.all(candidates.map((c) => lookInvitation(c.id, person, now)));
  const shown: InvitationForMe[] = [];
  candidates.forEach((c, i) => {
    const look = looks[i];
    if (look.state !== "ready") return;
    shown.push({ id: c.id, kind: c.kind, placeName: look.storeName, roleName: look.roleName, inviterName: c.inviterName, expiresAt: c.expiresAt.toISOString() });
  });
  return shown.slice(0, MAX_SHOWN);
}
