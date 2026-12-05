// The set-a-new-password form. A missing or refused token shows the expired line with a way to ask for a new link.
// Success goes to sign-in with `?reset=1`; every session is revoked by the server.

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { resetPassword } from "@/lib/auth-client";
import { CONNECTION_ERROR } from "@/lib/connection-error";
import { MAX_PASSWORD, MIN_PASSWORD } from "@/lib/password-limits";

const EXPIRED = "That link is invalid or has expired. Ask for a new one.";
const TOO_MANY = "Too many tries. Wait a minute and try again.";

export function ResetPasswordForm({ token, linkError = false }: { token: string | null; linkError?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [expired, setExpired] = useState(false);

  if (!token || linkError || expired) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
        <Card className="flex w-full max-w-sm flex-col gap-4">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Set a new password</h1>
          <p role="alert" className="text-sm text-danger">
            {EXPIRED}
          </p>
          <Button asChild variant="ghost">
            <Link href="/forgot-password">Reset your password</Link>
          </Button>
        </Card>
      </main>
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("password"));
    const confirm = String(form.get("confirm"));

    if (newPassword.length < MIN_PASSWORD) {
      setError(`Use at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (newPassword.length > MAX_PASSWORD) {
      setError(`Use at most ${MAX_PASSWORD} characters.`);
      return;
    }
    if (newPassword !== confirm) {
      setMismatch("Passwords don't match.");
      return;
    }
    setMismatch(undefined);
    setPending(true);

    // Offline, the request rejects instead of returning { error }.
    let failure: string | null = null;
    let expiredNow = false;
    try {
      const { error } = await resetPassword({ newPassword, token: token ?? "" });
      if (error) {
        const code = (error as { code?: string }).code;
        if (code === "INVALID_TOKEN" || error.status === 400) expiredNow = true;
        else failure = error.status === 429 ? TOO_MANY : "Couldn't save the password. Try again.";
      }
    } catch {
      failure = CONNECTION_ERROR;
    }

    if (expiredNow) {
      setPending(false);
      setExpired(true);
      return;
    }
    if (failure) {
      setPending(false);
      setError(failure);
      return;
    }

    // Still "Saving password…" until the sign-in page replaces this one.
    router.push("/sign-in?reset=1");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
      <Card className="w-full max-w-sm">
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Set a new password</h1>

          <Input label="New password" name="password" type="password" required minLength={MIN_PASSWORD} autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters.`} />
          <Input label="Confirm password" name="confirm" type="password" required autoComplete="new-password" error={mismatch} />

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}

          <Button type="submit" loading={pending} loadingText="Saving password…">
            Save password
          </Button>
        </form>
      </Card>
    </main>
  );
}
