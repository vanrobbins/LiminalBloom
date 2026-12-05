// The sign-in form. Client-side because it holds the pending and error states;
// page.tsx around it reads the return path (an invitation link comes through here).

"use client";

import { Check, KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { signIn } from "@/lib/auth-client";
import { CONNECTION_ERROR } from "@/lib/connection-error";
import { authHref, safeReturnTarget } from "@/lib/return-path";

import { usePasskeySignIn } from "./use-passkey-sign-in";

export type SignInNotice = "confirmed" | "expired" | "reset";

const NOTICE_TEXT: Record<SignInNotice, string> = {
  confirmed: "Your email is confirmed. Sign in.",
  expired: "That link has expired. Sign in and we'll send a new one.",
  reset: "Password changed. Sign in.",
};

/** `next` is where to go afterwards: a path on this site or the schedule app, or nothing for the usual first page. */
export function SignInForm({
  next,
  scheduleOrigin,
  notice,
  forgotPassword = false,
}: {
  next: string | null;
  scheduleOrigin?: string | null;
  notice?: SignInNotice | null;
  forgotPassword?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const target = safeReturnTarget(next, scheduleOrigin);
  // An external target leaves this app, so it is a full navigation rather than a router push.
  const goBack = () => (target?.external ? window.location.assign(target.href) : router.push(target?.href ?? "/home"));
  // A passkey sign-in ends where a password one does: no code step, the passkey is the second factor.
  const passkey = usePasskeySignIn(() => {
    goBack();
    router.refresh();
  });

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);

    const form = new FormData(event.currentTarget);

    // Offline, the request rejects instead of returning { error }.
    let failure: string | null = null;
    let needsCode = false;
    try {
      const { data, error } = await signIn.email({
        email: String(form.get("email")),
        password: String(form.get("password")),
        // Better Auth: false = a cookie that ends with the browser and a 24-hour session;
        // true = 7 days, extended each day. Off unless ticked: store tablets are shared.
        rememberMe: form.get("rememberMe") === "on",
      });
      // Deliberately vague: saying which of the two was wrong tells an
      // attacker whether an email address has an account here.
      // 403: the password was right but the address is not confirmed (mail on); Better Auth has sent a fresh link. No
      // `callbackURL` is sent: one would turn a good sign-in into a redirect answer.
      if (error) failure = error.status === 429 ? "Too many sign-in attempts. Wait a moment, then try again." : error.status === 403 ? "Confirm your email first. We sent you a new link." : "That email and password do not match.";
      // An account with two-factor on gets no session yet: Better Auth answers 200 with twoFactorRedirect.
      else needsCode = (data as { twoFactorRedirect?: boolean } | null | undefined)?.twoFactorRedirect === true;
    } catch {
      failure = CONNECTION_ERROR;
    }

    if (failure) {
      setPending(false);
      setError(failure);
      return;
    }

    // The code page keeps the return path; there is no session to refresh yet.
    if (needsCode) {
      router.push(authHref("/sign-in/two-factor", next, scheduleOrigin));
      return;
    }

    // Still "Signing in…" until /home replaces this page. Clearing it
    // here left an idle button for the second the server took to render.
    goBack();
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
      <Card className="w-full max-w-sm">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Sign in</h1>

          {/* "webauthn" lets the browser list this person's passkeys under the field (usePasskeySignIn). */}
          <Input label="Work email" name="email" type="email" required autoComplete="username webauthn" />
          <Input
            label="Password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
          />
          {forgotPassword ? (
            <Button asChild variant="ghost" className="self-start">
              <a href="/forgot-password">Forgot password?</a>
            </Button>
          ) : null}

          {/* The real checkbox is the 44 px row, see-through and on top; the box beside it is only the picture of it. */}
          <label className="group relative flex min-h-11 items-center gap-3 text-ink">
            <input type="checkbox" name="rememberMe" className="peer absolute inset-0 h-11 w-full cursor-pointer opacity-0" />
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded border border-line-strong bg-raised group-has-checked:border-brand group-has-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
            >
              <Check strokeWidth={2.5} className="size-4 text-on-brand opacity-0 group-has-checked:opacity-100" />
            </span>
            Keep me signed in
          </label>

          {notice ? (
            <p role="status" className="text-sm text-ink">
              {NOTICE_TEXT[notice]}
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}

          <Button type="submit" loading={pending} loadingText="Signing in…">
            Sign in
          </Button>

          <Button type="button" variant="secondary" loading={passkey.passkeyPending} loadingText="Waiting for your passkey…" onClick={() => void passkey.signInWithPasskey()}>
            <KeyRound aria-hidden="true" strokeWidth={1.75} className="size-5" />
            Sign in with a passkey
          </Button>
          {passkey.passkeyError ? (
            <p role="alert" className="text-sm text-danger">
              {passkey.passkeyError}
            </p>
          ) : null}

          <Button asChild variant="ghost">
            <a href={authHref("/sign-up", next, scheduleOrigin)}>Need an account? Create one</a>
          </Button>
        </form>
      </Card>
    </main>
  );
}
