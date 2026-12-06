"use server";

// Accepting an invitation (spec 0.7, 4.8). A server action is a public entry point
// (proposal 8.3), so it checks the session itself. The person, and the email the
// invitation must match, come from the session, never from an argument. This is
// not behind a permission switch: the person has no store or role yet, which is
// the point (app/server-actions-guard.test.ts names it, with the reason).

import { termsAgreed } from "@liminal-bloom/auth/terms";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { acceptInvitation, type AcceptOutcome } from "@/lib/access/invitation-accept";
import { setActiveStore } from "@/lib/access/set-active-store";
import { auth } from "@/lib/auth";
import { isUnconfirmed } from "@/lib/email-confirm";
import { agreePath } from "@/lib/legal/agree-path";
import { declineInvitation, type DeclineOutcome } from "@/lib/invitations/decline";
import { acceptCompanyInvitation } from "@/lib/companies/invite-accept";
import { firstCompanyStore } from "@/lib/companies/first-store";

export type AcceptResult = Exclude<AcceptOutcome, { status: "accepted" }> | { status: "accepted"; storeName: string; roleName: string } | { status: "signed-out" | "invalid" | "unconfirmed" };

export async function acceptInvitationAction(invitationId: unknown): Promise<AcceptResult> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return { status: "signed-out" };
  // Joining a store is acting for the account: the address must be confirmed first (0.8.4 spec 4.1).
  if (isUnconfirmed(session.user)) return { status: "unconfirmed" };
  const parsed = z.string().min(1).max(200).safeParse(invitationId);
  if (!parsed.success) return { status: "invalid" };
  // Nothing is joined before the current terms are agreed (0.8.11 review A1): /agree, then back to this invitation.
  if (!termsAgreed(session.user.termsVersion)) redirect(agreePath(`/invite/${encodeURIComponent(parsed.data)}`));

  const person = { id: session.user.id, name: session.user.name, email: session.user.email };
  // A company invitation (spec 0.7.1 6.5) when the id is one; otherwise a store's.
  const company = await acceptCompanyInvitation(person, parsed.data);
  if (company) {
    if (company.status !== "accepted") return company;
    // Work in the company's first store, if it has one yet (a regional manager's: the region's first).
    const first = await firstCompanyStore(company.companyId, company.regionId);
    if (first) await setActiveStore(session.session.id, session.user.id, first).catch((error: unknown) => console.error("accept company invitation: store not made active", first, error));
    return { status: "accepted", storeName: company.companyName, roleName: company.roleName };
  }
  const out = await acceptInvitation(person, parsed.data);
  if (out.status !== "accepted") return out;

  // Open the store they just joined. If this fails they are still in: the next
  // request opens a store they belong to (resolveAccess), so say accepted.
  try {
    await setActiveStore(session.session.id, session.user.id, out.storeId);
  } catch (error) {
    console.error("accept invitation: store not made active", out.storeId, error);
  }
  return { status: "accepted", storeName: out.storeName, roleName: out.roleName };
}

export type DeclineResult = DeclineOutcome | { status: "signed-out" | "invalid" | "unconfirmed" };

/** Declining needs the same sign-in as accepting: the person and email come from the session, so a forwarded link can't decline for someone. */
export async function declineInvitationAction(invitationId: unknown): Promise<DeclineResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return { status: "signed-out" };
  if (isUnconfirmed(session.user)) return { status: "unconfirmed" };
  const parsed = z.string().min(1).max(200).safeParse(invitationId);
  if (!parsed.success) return { status: "invalid" };
  if (!termsAgreed(session.user.termsVersion)) redirect(agreePath(`/invite/${encodeURIComponent(parsed.data)}`));
  return declineInvitation({ id: session.user.id, name: session.user.name, email: session.user.email }, parsed.data);
}
