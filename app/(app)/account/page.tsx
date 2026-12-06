// Who is signed in, and the stores they belong to. Inside the app shell,
// which links here from its navigation and account menu.
//
// requireMember() reads the session on the SERVER, from the request's
// cookies, and redirects a signed-out visitor before any of this page is
// sent -- protected content never reaches a browser that should not have it
// (proposal section 8.3). This is the pattern every signed-in screen follows.

import Link from "next/link";
import { LegalLinks } from "@liminal-bloom/ui/legal-links";
import { Plus, Store } from "lucide-react";

import { StatusPicker } from "@/components/presence/status-picker";
import { AccountInvitations } from "@/components/invite/account-invitations";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AccountCompanyCard } from "@/components/company-request/account-company-card";
import { DeleteAccountCard } from "@/components/account/delete-account-card";
import { DownloadDataCard } from "@/components/account/download-data-card";
import { PasskeyCard } from "@/components/passkeys/passkey-card";
import { SignOutButton } from "@/components/paused/sign-out-button";
import { RequiredTwoFactor } from "@/components/two-factor/required-setup";
import { TwoFactorCard } from "@/components/two-factor/account-card";
import { requestCardFor, standingCompanyOf } from "@/lib/companies/request-reads";
import { requireAccountPerson } from "@/lib/current-member";
import { emailStatusFor, type EmailStatus } from "@/lib/email-status";
import { invitationsForMe } from "@/lib/invitations/for-me";
import { readOwnStatus } from "@/lib/presence/status";
import { inAppInvitationsOn } from "@/lib/invitations/settings";
import { homeAfterTwoFactor } from "@/lib/setup/after-two-factor";
import { twoFactorStatus } from "@/lib/two-factor/status";

import { ChangePasswordForm } from "./change-password-form";
import { deleteAccountAction } from "./delete-actions";
import { downloadMyDataAction } from "./export-actions";
import { EmailRow } from "./email-row";
import { allowPasskeyAddAction, removePasskeyAction, renamePasskeyAction } from "./passkey-actions";
import { confirmTwoFactorAction, disableTwoFactorAction, newBackupCodesAction, startTwoFactorAction } from "./two-factor-actions";

export const dynamic = "force-dynamic";

const PASSKEY_ACTIONS = { allow: allowPasskeyAddAction, rename: renamePasskeyAction, remove: removePasskeyAction };

/** Own presence status (0.7.2b): the same picker as the account menu, here with room to write the note. */
function AccountStatus({ initial }: { initial: Awaited<ReturnType<typeof readOwnStatus>> }) {
  return (
    <section id="status" aria-label="Status" className="scroll-mt-20">
      <Card compact>
        <StatusPicker initial={initial} />
      </Card>
    </section>
  );
}

function AccountCards({ user, two, emailStatus, scheduleAppUrl }: { user: { name: string; email: string }; two: Awaited<ReturnType<typeof twoFactorStatus>>; emailStatus: EmailStatus; scheduleAppUrl: string | null }) {
  return (
    <>
      <Card compact>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-ink-muted">Name</dt>
            <dd className="text-ink">{user.name}</dd>
          </div>
          <EmailRow email={user.email} status={emailStatus} />
        </dl>
      </Card>

      {scheduleAppUrl ? (
        <Card compact>
          <a href={scheduleAppUrl} className="flex min-h-11 items-center justify-between gap-4 text-sm text-ink underline-offset-4 hover:underline">
            Personal schedules
            <span aria-hidden="true" className="text-ink-muted">&rarr;</span>
          </a>
        </Card>
      ) : null}

      <ChangePasswordForm />

      <PasskeyCard passkeys={two.passkeys} needsCode={two.on} {...PASSKEY_ACTIONS} />

      <TwoFactorCard status={two} start={startTwoFactorAction} confirm={confirmTwoFactorAction} makeCodes={newBackupCodesAction} disable={disableTwoFactorAction} />

      <DownloadDataCard action={downloadMyDataAction} />

      <DeleteAccountCard email={user.email} askCode={two.on} action={deleteAccountAction} />

      <LegalLinks />
    </>
  );
}

export default async function AccountPage() {
  // Membership-checked, so a store this person was removed from is never
  // shown as theirs. A person whose role asks for two-step sign-in and who has
  // none is not let into the app, so this page is where they set it up: it shows
  // only that (and Sign out), never a redirect back to itself.
  const person = await requireAccountPerson();
  if (person.kind === "needs-two-factor") {
    return (
      <RequiredTwoFactor
        roleName={person.roleName}
        doneHref={await homeAfterTwoFactor(person)}
        start={startTwoFactorAction}
        confirm={confirmTwoFactorAction}
        allow={allowPasskeyAddAction}
        rename={renamePasskeyAction}
        footer={
          <>
            <DownloadDataCard bare action={downloadMyDataAction} />
            <DeleteAccountCard bare email={person.user.email} askCode={false} action={deleteAccountAction} />
          </>
        }
      />
    );
  }
  const { user } = person;
  const scheduleAppUrl = process.env.SCHEDULE_APP_URL ?? null;
  const [two, standing, requestCard, invites, invitesOn, ownStatus, emailStatus] = await Promise.all([
    twoFactorStatus(user.id),
    standingCompanyOf(user.id),
    requestCardFor(user.id),
    invitationsForMe({ id: user.id, email: user.email }),
    inAppInvitationsOn(user.id),
    readOwnStatus(user.id),
    emailStatusFor(user.id),
  ]);
  if (person.kind === "paused" || person.kind === "company-only") {
    // No app shell: every store is paused, or a company person has no store yet. The account on its own, with a way
    // back and out (DECISIONS 11-23); no store list, since there is no store to show or to create from here.
    return (
      <main className="flex min-h-screen justify-center bg-surface px-4 py-16">
        <div className="flex w-full max-w-2xl flex-col gap-4">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Account</h1>
          <Link href={person.kind === "paused" ? "/paused" : "/company"} className="self-start text-sm text-ink-muted underline-offset-4 hover:underline">
            ← Back
          </Link>
          <AccountCards user={user} two={two} emailStatus={emailStatus} scheduleAppUrl={scheduleAppUrl} />
          <AccountStatus initial={ownStatus} />
          <AccountCompanyCard standing={standing} card={requestCard} />
          <AccountInvitations rows={invites} on={invitesOn} />
          <SignOutButton />
        </div>
      </main>
    );
  }
  const { stores, activeStoreId } = person;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader title="Account" />
      <AccountCards user={user} two={two} emailStatus={emailStatus} scheduleAppUrl={scheduleAppUrl} />
      <AccountStatus initial={ownStatus} />
      <AccountCompanyCard standing={standing} card={requestCard} />
      <AccountInvitations rows={invites} on={invitesOn} />

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-ink">
          {stores.length === 1 ? "Your store" : "Your stores"}
        </h2>
        <ul className="flex flex-col gap-2">
          {stores.map((store) => {
            const isActive = store.id === activeStoreId;

            return (
              <li key={store.id} aria-current={isActive ? "true" : undefined}>
                <Card compact className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
                  <span className="flex min-w-0 flex-col">
                    <span className="text-ink wrap-break-word">{store.name}</span>
                    {isActive ? <span className="text-ink-muted">Working in</span> : null}
                  </span>
                  {isActive ? (
                    <Button asChild icon variant="secondary">
                      <Link href="/store" aria-label="Open Store">
                        <Store aria-hidden="true" strokeWidth={1.75} className="size-5" />
                      </Link>
                    </Button>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
        <Button asChild variant="secondary" className="self-start">
          <Link href="/create-store">
            <Plus aria-hidden="true" strokeWidth={1.75} className="size-4" />
            Create a store
          </Link>
        </Button>
      </section>
    </div>
  );
}
