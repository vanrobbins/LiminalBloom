// The code step of sign-in. Reads `?next=` as the sign-in page does and passes it, with the schedule
// origin (SCHEDULE_APP_URL), to the form, plus whether mail is on (the emailed code is offered only then). No guard: Better Auth's own challenge cookie decides whether a code can be
// checked, and the form says "This sign-in timed out" when there is none.

import { servicesFromEnv } from "@liminal-bloom/services/config";

import { safeReturnTarget } from "@/lib/return-path";

import { TwoFactorForm } from "./form";

export default async function TwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const scheduleOrigin = process.env.SCHEDULE_APP_URL ?? null;
  const target = safeReturnTarget(
    typeof next === "string" ? next : null,
    scheduleOrigin,
  );
  return (
    <TwoFactorForm
      next={target?.href ?? null}
      scheduleOrigin={scheduleOrigin}
      mailOn={servicesFromEnv(process.env).mail !== "off"}
    />
  );
}
