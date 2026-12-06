// Where a signed-in person with no store lands (spec 0.7, 4.8): accept an invitation
// that is waiting for their email (by name: the invite link is the secret, so they
// paste it to accept), or create a store. It replaces the redirect to
// /create-store, which stays the form. Someone who has a store has no business here,
// and someone signed out has nothing to show.

import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { DeleteAccountCard } from "@/components/account/delete-account-card";
import { DownloadDataCard } from "@/components/account/download-data-card";
import { SignOutQuiet } from "@/components/auth/sign-out-link";
import { RequestCard } from "@/components/company-request/request-card";
import { PageShell } from "@/components/invite/page-shell";
import { AskButton } from "@/components/help/ask-button";
import { ReplyBanner } from "@/components/help/reply-banner";
import { deleteAccountAction } from "@/app/(app)/account/delete-actions";
import { downloadMyDataAction } from "@/app/(app)/account/export-actions";
import { InvitationsSwitch } from "@/app/(app)/account/invitations-switch";
import { PasteLinkForm } from "@/components/invite/paste-link-form";
import { ForMeList } from "@/components/invite/for-me-list";
import { WaitingList } from "@/components/invite/waiting-list";
import { Button } from "@/components/ui/button";
import { pendingInvitationsFor } from "@/lib/access/invitation-look";
import { auth } from "@/lib/auth";
import { requestCardFor } from "@/lib/companies/request-reads";
import { getCurrentMember } from "@/lib/current-member";
import { helpRepliesFor } from "@/lib/help/badge";
import { invitationsForMe } from "@/lib/invitations/for-me";
import { inAppInvitationsOn } from "@/lib/invitations/settings";
import { hasAuthenticatorApp } from "@/lib/two-factor/has-second-factor";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  const current = await getCurrentMember();
  if (current.kind === "signed-out") redirect("/sign-in");
  if (current.kind === "unconfirmed") redirect("/verify-email");
  if (current.kind === "needs-terms") redirect("/agree");
  if (current.kind === "member") redirect("/home");
  // A role in the store they belong to asks for two-step sign-in first; Account is where it is set up.
  if (current.kind === "needs-two-factor") redirect("/account");
  // Every store they belong to is paused: they are not "without a store", so say what happened.
  if (current.kind === "paused") redirect("/paused");
  // A company role and no store yet: the company page is their home.
  if (current.kind === "company-only") redirect("/company");

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const person = { id: session.user.id, email: session.user.email };
  const [forMe, inAppOn, helpReplies, requestCard] = await Promise.all([invitationsForMe(person), inAppInvitationsOn(person.id), helpRepliesFor(session.user.id), requestCardFor(session.user.id)]);
  // Only the ids the Accept list actually shows are left out of the names-only list (a row addressed to this account that
  // the list did not show, say past its 20, still gets named); the whole names-only list hides when the switch is off.
  const waiting = await pendingInvitationsFor(person, { excludeIds: forMe.map((i) => i.id) });

  return (
    <PageShell>
      <h1 className="text-3xl font-semibold tracking-tight text-ink">Welcome</h1>
      <ReplyBanner replies={helpReplies} />
      <p className="text-ink-muted">You&apos;re not in a store yet.</p>
      {forMe.length > 0 ? (
        <section aria-labelledby="for-me-heading" className="flex flex-col gap-2">
          <h2 id="for-me-heading" className="text-lg font-semibold text-ink">
            Invitations for you
          </h2>
          <ForMeList invitations={forMe} />
        </section>
      ) : null}
      {inAppOn && waiting.length > 0 ? (
        <WaitingList invitations={waiting} />
      ) : !inAppOn ? (
        <p className="text-sm text-ink-muted">In-app invitations are off. Invitations reach you only by a link someone sends you.</p>
      ) : forMe.length > 0 ? null : (
        <p className="text-sm text-ink-muted">No invitations are waiting for {session.user.email}. If someone invited you, paste the link they sent below.</p>
      )}
      <InvitationsSwitch initiallyOn={inAppOn} />
      <PasteLinkForm />
      <Button asChild variant="secondary">
        <Link href="/create-store">Create a store</Link>
      </Button>
      {requestCard ? (
        <RequestCard card={requestCard} />
      ) : (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-ink">Request a company</h2>
          <p className="text-sm text-ink-muted">For a chain with several stores. Liminal Bloom approves each company.</p>
          <Button asChild variant="secondary">
            <Link href="/request-company">Request a company</Link>
          </Button>
        </section>
      )}
      <AskButton kind="account" from="/welcome" />
      {/* Someone with no store cannot open Account, so their data and their way out are here too (0.8.10.5). */}
      <section aria-labelledby="your-account" className="flex flex-col gap-3 border-t border-line-subtle pt-4">
        <h2 id="your-account" className="text-sm font-medium text-ink">
          Your account
        </h2>
        <DownloadDataCard bare action={downloadMyDataAction} />
        <DeleteAccountCard bare email={session.user.email} askCode={await hasAuthenticatorApp(session.user.id)} action={deleteAccountAction} />
      </section>
      <SignOutQuiet />
    </PageShell>
  );
}
