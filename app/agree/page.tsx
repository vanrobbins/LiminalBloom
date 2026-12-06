// /agree: where a signed-in person who has not agreed to the current terms is sent (0.8.10.5). A bare card, no app shell:
// the terms, Agree and continue, and Sign out. `?next=` is where to go afterwards (checked again in the action).

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { redirect } from "next/navigation";

import { deleteAccountAction } from "@/app/(app)/account/delete-actions";
import { downloadMyDataAction } from "@/app/(app)/account/export-actions";
import { DeleteAccountCard } from "@/components/account/delete-account-card";
import { DownloadDataCard } from "@/components/account/download-data-card";
import { PageShell } from "@/components/invite/page-shell";
import { SignOutButton } from "@/components/paused/sign-out-button";
import { Button } from "@/components/ui/button";
import { getCurrentMember } from "@/lib/current-member";
import { safeReturnTarget } from "@/lib/return-path";
import { hasAuthenticatorApp } from "@/lib/two-factor/has-second-factor";

import { agreeAction } from "./actions";

export const dynamic = "force-dynamic";

type Param = string | string[] | undefined;

export default async function AgreePage({ searchParams }: { searchParams: Promise<{ next?: Param }> }) {
  const current = await getCurrentMember();
  if (current.kind === "signed-out") redirect("/sign-in");
  if (current.kind === "unconfirmed") redirect("/verify-email");
  const { next } = await searchParams;
  const target = safeReturnTarget(typeof next === "string" ? next : null, process.env.SCHEDULE_APP_URL);
  // Already agreed: nothing to do here.
  if (current.kind !== "needs-terms") redirect(target?.href ?? "/home");

  return (
    <PageShell>
      <h1 className="text-3xl font-semibold tracking-tight text-ink">Agree to continue</h1>
      <p className="text-ink-muted">
        Read the{" "}
        <a href="/terms" target="_blank" rel="noopener" className="text-ink underline underline-offset-2">
          Terms
        </a>{" "}
        and the{" "}
        <a href="/privacy" target="_blank" rel="noopener" className="text-ink underline underline-offset-2">
          Privacy Policy
        </a>{" "}
        (version {TERMS_VERSION}), then agree to keep using Liminal Bloom. You must be 16 or older.
      </p>
      <form action={agreeAction} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={target?.href ?? ""} />
        <Button type="submit">Agree and continue</Button>
      </form>
      <SignOutButton />
      <section aria-labelledby="dont-agree" className="flex flex-col gap-3 border-t border-line-subtle pt-4">
        <h2 id="dont-agree" className="text-base font-semibold text-ink">
          Don&apos;t agree?
        </h2>
        <p className="text-sm text-ink-muted">You can take your data with you, or delete your account.</p>
        <div className="mt-2 flex flex-col gap-8">
          <DownloadDataCard bare action={downloadMyDataAction} />
          <DeleteAccountCard bare email={current.user.email} askCode={await hasAuthenticatorApp(current.user.id)} action={deleteAccountAction} />
        </div>
      </section>
    </PageShell>
  );
}
