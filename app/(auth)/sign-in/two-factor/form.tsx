// The code step of sign-in for an account with two-factor on (spec 0.7.1 8.3): the six digits from
// the authenticator app, or a backup code. Better Auth holds the half-finished sign-in in a cookie for
// 10 minutes and limits the tries, so nothing is kept here. The browser calls the two verify routes,
// which stay open on purpose. "Trust this device for 30 days" (A3b) skips the code at the next password sign-in
// from this browser. That sign-in has no `two_factor_at`, so a Liminal Bloom admin is still asked for a code at /admin.

"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CodeField, type CodeMethod } from "@/components/two-factor/code-field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";
import { CONNECTION_ERROR } from "@/lib/connection-error";
import { authHref, safeReturnTarget } from "@/lib/return-path";
import {
  twoFactorRefusal,
  type SignInRefusal,
} from "@/lib/two-factor/sign-in-refusal";

export function TwoFactorForm({
  next,
  scheduleOrigin,
  mailOn = false,
}: {
  next: string | null;
  scheduleOrigin?: string | null;
  mailOn?: boolean;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<CodeMethod | "email">("totp");
  const [problem, setProblem] = useState<SignInRefusal | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const target = safeReturnTarget(next, scheduleOrigin);
  // An external target leaves this app, so it is a full navigation rather than a router push.
  const goBack = () =>
    target?.external
      ? window.location.assign(target.href)
      : router.push(target?.href ?? "/home");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    setPending(true);
    const data = new FormData(event.currentTarget);
    const code = String(data.get("code")).trim();
    const trustDevice = data.get("trustDevice") === "on";

    let refusal: SignInRefusal | null = null;
    try {
      // The emailed code never offers "trust this device" (and createAuth strips it if posted anyway).
      const { error } =
        method === "email"
          ? await authClient.twoFactor.verifyOtp({ code })
          : method === "backup"
            ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
            : await authClient.twoFactor.verifyTotp({ code, trustDevice });
      if (error)
        refusal = twoFactorRefusal(error, method === "email" ? "totp" : method);
    } catch {
      refusal = { message: CONNECTION_ERROR, restart: false };
    }

    if (refusal) {
      setPending(false);
      setProblem(refusal);
      return;
    }
    // Still "Verifying…" until the next page replaces this one.
    goBack();
    router.refresh();
  }

  function swapMethod() {
    setMethod(method === "totp" ? "backup" : "totp");
    setProblem(null);
  }

  async function emailCode() {
    setProblem(null);
    setPending(true);
    let failed = false;
    try {
      const { error } = await authClient.twoFactor.sendOtp();
      failed = Boolean(error);
    } catch {
      failed = true;
    }
    setPending(false);
    if (failed)
      setProblem({
        message: "We couldn't send a code. Try again, or use another method.",
        restart: false,
      });
    else {
      setMethod("email");
      setSent(true);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
      <Card className="w-full max-w-sm">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">
            Two-step sign-in
          </h1>
          <p className="text-ink-muted">
            {method === "email"
              ? sent
                ? "We emailed you a code. It works for 5 minutes."
                : "Enter the emailed code."
              : method === "backup"
                ? "Enter one of your backup codes."
                : "Enter the code from your authenticator app."}
          </p>

          {/* Keyed by method so swapping starts with an empty field. */}
          <CodeField
            key={method}
            method={method === "email" ? "totp" : method}
            label={method === "email" ? "Code from your email" : undefined}
            error={problem?.message}
          />

          {/* The real checkbox is the 44 px row, see-through and on top; the box beside it is only the picture of it. */}
          {method === "email" ? null : (
            <label className="group relative flex min-h-11 items-center gap-3 text-ink">
              <input
                type="checkbox"
                name="trustDevice"
                className="peer absolute inset-0 h-11 w-full cursor-pointer opacity-0"
              />
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center rounded border border-line-strong bg-raised group-has-checked:border-brand group-has-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
              >
                <Check
                  strokeWidth={2.5}
                  className="size-4 text-on-brand opacity-0 group-has-checked:opacity-100"
                />
              </span>
              Trust this device for 30 days
            </label>
          )}

          {problem ? (
            // The message shows under the field (red border, aria-invalid); this copy is for screen readers only.
            <p role="alert" className="sr-only">
              {problem.message}
            </p>
          ) : null}
          {problem?.restart ? (
            <Button asChild variant="secondary">
              <a href={authHref("/sign-in", next, scheduleOrigin)}>
                Sign in again
              </a>
            </Button>
          ) : null}

          <Button type="submit" loading={pending} loadingText="Verifying…">
            Verify
          </Button>
          <Button type="button" variant="ghost" onClick={swapMethod}>
            {method === "totp"
              ? "Use a backup code instead"
              : "Use the app code instead"}
          </Button>
          {mailOn ? (
            <Button
              type="button"
              variant="ghost"
              onClick={emailCode}
              disabled={pending}
            >
              {method === "email"
                ? "Send a new code"
                : "Email me a code instead"}
            </Button>
          ) : null}
          {problem?.restart ? null : (
            <Button asChild variant="ghost">
              <a href={authHref("/sign-in", next, scheduleOrigin)}>
                Back to sign-in
              </a>
            </Button>
          )}
        </form>
      </Card>
    </main>
  );
}
