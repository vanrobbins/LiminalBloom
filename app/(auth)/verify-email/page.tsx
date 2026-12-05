// /verify-email: where a signed-in person with an unconfirmed address lands (0.8.4 spec 4.1). It stays open to them:
// Send the link again and Sign out. Anyone else is sent on (signed out to sign-in, confirmed to Home).

import { redirect } from "next/navigation";

import { SignOutQuiet } from "@/components/auth/sign-out-link";
import { SendLinkButton } from "@/components/auth/send-link-button";
import { Card } from "@/components/ui/card";
import { getCurrentMember } from "@/lib/current-member";
import { safeReturnTarget } from "@/lib/return-path";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const current = await getCurrentMember();
  if (current.kind === "signed-out") redirect("/sign-in");
  if (current.kind !== "unconfirmed") redirect("/home");

  // The schedule app sends people here with `next`; only the exact schedule origin or a same-origin path survives.
  const target = safeReturnTarget(typeof next === "string" ? next : null, process.env.SCHEDULE_APP_URL ?? null);

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
      <Card className="flex w-full max-w-sm flex-col gap-4">
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Confirm your email</h1>
        <p className="text-sm text-ink-muted">
          We sent a link to <span className="break-all text-ink">{current.user.email}</span>. Open it, then sign in again.
        </p>
        <SendLinkButton next={target?.href ?? null} />
        <SignOutQuiet />
      </Card>
    </main>
  );
}
