// The forgot-password form. Client-side for its pending and error states. The answer is the same whether or not an
// account uses the address (no enumeration), so the sent line is shown on every success.

"use client";

import { useRef, useState } from "react";

import { TurnstileField, type TurnstileHandle } from "@/components/auth/turnstile-field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requestPasswordReset } from "@/lib/auth-client";
import { CONNECTION_ERROR } from "@/lib/connection-error";

const CAPTCHA_FAILED = "Couldn't check you're a person. Try again.";
const CAPTCHA_WAIT_MS = 5000;
const CAPTCHA_CODES = ["MISSING_RESPONSE", "VERIFICATION_FAILED", "UNKNOWN_ERROR"];
const TOO_MANY = "Too many tries. Wait a minute and try again.";
const SENT = "If an account uses that email, a link is on its way.";

export function ForgotPasswordForm({ turnstileSiteKey = null }: { turnstileSiteKey?: string | null }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const captcha = useRef<TurnstileHandle>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const email = String(new FormData(event.currentTarget).get("email")).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter an email like name@store.com");
      return;
    }
    setPending(true);

    let captchaToken: string | null = null;
    if (turnstileSiteKey) {
      captchaToken = (await captcha.current?.token(CAPTCHA_WAIT_MS)) ?? null;
      if (!captchaToken) {
        setPending(false);
        setError(CAPTCHA_FAILED);
        return;
      }
    }

    // Offline, the request rejects instead of returning { error }.
    let failure: string | null = null;
    try {
      const body = { email, redirectTo: "/reset-password" };
      const result = captchaToken
        ? await requestPasswordReset(body, { headers: { "x-captcha-response": captchaToken } })
        : await requestPasswordReset(body);
      const { error } = result;
      if (error) {
        const code = (error as { code?: string }).code;
        failure = error.status === 429 ? TOO_MANY : code && CAPTCHA_CODES.includes(code) ? CAPTCHA_FAILED : "Couldn't send the link. Try again.";
      }
    } catch {
      failure = CONNECTION_ERROR;
    }

    if (failure) {
      // A refused token is spent: start a fresh check for the next try.
      if (turnstileSiteKey) captcha.current?.reset();
      setPending(false);
      setError(failure);
      return;
    }

    setPending(false);
    setSent(true);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
      <Card className="w-full max-w-sm">
        {sent ? (
          <div className="flex flex-col gap-4">
            <h1 className="text-3xl font-semibold tracking-tight text-ink">Reset your password</h1>
            <p role="status" className="text-sm text-ink">
              {SENT}
            </p>
            <Button asChild variant="ghost">
              <a href="/sign-in">Back to sign in</a>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <h1 className="text-3xl font-semibold tracking-tight text-ink">Reset your password</h1>
            <p className="text-sm text-ink-muted">Enter the email you use here. We will send a link to set a new password.</p>

            <Input label="Work email" name="email" type="email" required autoComplete="username" />
            <TurnstileField ref={captcha} siteKey={turnstileSiteKey} action="reset" />

            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}

            <Button type="submit" loading={pending} loadingText="Sending…">
              Send reset link
            </Button>

            <Button asChild variant="ghost">
              <a href="/sign-in">Back to sign in</a>
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
