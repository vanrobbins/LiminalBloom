// The create-account form. Client-side because it holds the pending and error
// states; everything else in the app stays a Server Component by default.
// page.tsx around it reads the return path (an invitation link comes through here).

"use client";

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { SendLinkButton } from "@/components/auth/send-link-button";
import { TermsCheckbox } from "@/components/auth/terms-checkbox";
import { TurnstileField, type TurnstileHandle } from "@/components/auth/turnstile-field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { signUp } from "@/lib/auth-client";
import { CONNECTION_ERROR } from "@/lib/connection-error";
import { authHref, safeReturnTarget } from "@/lib/return-path";

type Fields = { name?: string; email?: string; password?: string; terms?: string };

const CAPTCHA_FAILED = "Couldn't check you're a person. Try again.";
const CAPTCHA_WAIT_MS = 5000;
const CAPTCHA_CODES = ["MISSING_RESPONSE", "VERIFICATION_FAILED", "UNKNOWN_ERROR"];

/** What is wrong with the form, one short message each (keys are the field names, in page order; `terms` is the box). */
export function signUpProblems(v: { name: string; email: string; password: string; terms: boolean }): Fields {
  const out: Fields = {};
  if (v.name.trim().length === 0) out.name = "Enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) out.email = "Enter an email like name@store.com";
  if (v.password.length < 8) out.password = "Use at least 8 characters.";
  if (!v.terms) out.terms = "Tick the box to create an account.";
  return out;
}

/** `next` is where to go afterwards: a path on this site or the schedule app, or nothing for the usual first page. */
export function SignUpForm({
  next,
  scheduleOrigin,
  turnstileSiteKey = null,
}: {
  next: string | null;
  scheduleOrigin?: string | null;
  turnstileSiteKey?: string | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const [pending, setPending] = useState(false);
  const captcha = useRef<TurnstileHandle>(null);
  // Set when mail confirmation is on: the address to say we wrote to (0.8.4 spec 4.1).
  const [checkEmail, setCheckEmail] = useState<string | null>(null);
  const target = safeReturnTarget(next, scheduleOrigin);
  // An external target leaves this app, so it is a full navigation rather than a router push.
  const goBack = () => (target?.external ? window.location.assign(target.href) : router.push(target?.href ?? "/home"));

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const form = new FormData(event.currentTarget);
    // The browser's own bubble names one field and covers the next label, so the form checks for itself (noValidate)
    // and puts each message under its field. The typed values stay: the fields are not controlled or reset.
    const problems = signUpProblems({ name: String(form.get("name")), email: String(form.get("email")), password: String(form.get("password")), terms: form.get("acceptTerms") !== null });
    setFields(problems);
    const firstBad = (["name", "email", "password", "terms"] as const).find((k) => problems[k]);
    if (firstBad) {
      (event.currentTarget.elements.namedItem(firstBad === "terms" ? "acceptTerms" : firstBad) as HTMLInputElement | null)?.focus();
      return;
    }
    setPending(true);

    // With Turnstile on, the token travels in a header; no token after 5 s means the widget never passed.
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
    let needsConfirm = false;
    try {
      // Better Auth's default is a 7-day session; new staff joining on a shared store tablet
      // start short, like sign-in does until "Keep me signed in" is ticked. The server accepts
      // rememberMe on sign-up but the client's types leave it out, so the body is built apart
      // (a variable is not checked for extra keys).
      const body = {
        name: String(form.get("name")),
        email: String(form.get("email")),
        password: String(form.get("password")),
        rememberMe: false,
        // The server refuses a sign-up without the version this page showed (packages/auth create-auth.ts).
        acceptTerms: TERMS_VERSION,
      };
      const result = captchaToken
        ? await signUp.email(body, { headers: { "x-captcha-response": captchaToken } })
        : await signUp.email(body);
      const { data, error } = result;
      if (error) {
        const code = (error as { code?: string }).code;
        failure = code && CAPTCHA_CODES.includes(code) ? CAPTCHA_FAILED : error.message || "Could not create the account.";
      }
      // Confirmation on: no session (`token: null`), for a new address and an existing one alike.
      else needsConfirm = (data as { token?: string | null } | null | undefined)?.token === null;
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

    if (needsConfirm) {
      setPending(false);
      setCheckEmail(String(form.get("email")).trim());
      return;
    }

    // Still "Creating account…" until /home replaces this page. Clearing
    // it here left an idle button for the second the server took to render.
    goBack();
    router.refresh();
  }

  if (checkEmail) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
        <Card className="flex w-full max-w-sm flex-col gap-4">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Check your email</h1>
          <p className="text-sm text-ink-muted">
            We sent a link to <span className="break-all text-ink">{checkEmail}</span>. Open it to finish, then sign in.
          </p>
          <SendLinkButton email={checkEmail} next={target?.href ?? null} />
          <Button asChild variant="ghost">
            <a href={authHref("/sign-in", next, scheduleOrigin)}>Sign in</a>
          </Button>
        </Card>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
      <Card className="w-full max-w-sm">
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">
            Create account
          </h1>

          <Input label="Name" name="name" required autoComplete="name" error={fields.name} />
          <Input label="Work email" name="email" type="email" required autoComplete="email" error={fields.email} />
          <Input
            label="Password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            hint="At least 8 characters."
            error={fields.password}
          />
          <TermsCheckbox error={fields.terms} />
          <TurnstileField ref={captcha} siteKey={turnstileSiteKey} action="sign-up" />

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}

          <Button type="submit" loading={pending} loadingText="Creating account…">
            Create account
          </Button>

          <Button asChild variant="ghost">
            <a href={authHref("/sign-in", next, scheduleOrigin)}>Already have an account? Sign in</a>
          </Button>
        </form>
      </Card>
    </main>
  );
}
