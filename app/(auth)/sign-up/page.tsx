// Create an account. Reads `?next=` (where an invitation link sends a signed-out
// visitor back to), and hands it to the form with the schedule origin (SCHEDULE_APP_URL) it may also return to.
// The Turnstile site key is read here at request time (never NEXT_PUBLIC_): null means no widget.

import { safeReturnTarget } from "@/lib/return-path";
import { servicesFromEnv } from "@liminal-bloom/services/config";

import { SignUpForm } from "./form";

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const scheduleOrigin = process.env.SCHEDULE_APP_URL ?? null;
  const target = safeReturnTarget(typeof next === "string" ? next : null, scheduleOrigin);
  const turnstileSiteKey = servicesFromEnv(process.env).captcha?.siteKey ?? null;
  return <SignUpForm next={target?.href ?? null} scheduleOrigin={scheduleOrigin} turnstileSiteKey={turnstileSiteKey} />;
}
