// Sign in. Reads `?next=` (where an invitation link sends a signed-out
// visitor back to), and hands it to the form with the schedule origin (SCHEDULE_APP_URL) the form may return to.
// `?confirmed=1` (the email link) and `?reset=1` (a password reset) become a notice line; a bad or expired link comes
// back as `&error=…` on the same address, which turns the confirmed line into "expired".

import { servicesFromEnv } from "@liminal-bloom/services/config";

import { safeReturnTarget } from "@/lib/return-path";

import { SignInForm, type SignInNotice } from "./form";

type Param = string | string[] | undefined;

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: Param; confirmed?: Param; reset?: Param; error?: Param }> }) {
  const { next, confirmed, reset, error } = await searchParams;
  const scheduleOrigin = process.env.SCHEDULE_APP_URL ?? null;
  const target = safeReturnTarget(typeof next === "string" ? next : null, scheduleOrigin);
  const notice: SignInNotice | null = reset === "1" ? (error ? null : "reset") : confirmed === "1" ? (error ? "expired" : "confirmed") : null;
  // "Forgot password?" shows only while mail is on (the reset mail needs it).
  const forgotPassword = servicesFromEnv(process.env).mail !== "off";
  return <SignInForm next={target?.href ?? null} scheduleOrigin={scheduleOrigin} notice={notice} forgotPassword={forgotPassword} />;
}
