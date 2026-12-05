// /forgot-password: asks for an email and mails a reset link (0.8.4 spec 4.2). Turnstile sits under the email field
// (site key read here at request time, never NEXT_PUBLIC_). Off while mail is off.

import { notFound } from "next/navigation";
import { servicesFromEnv } from "@liminal-bloom/services/config";

import { ForgotPasswordForm } from "./form";

// Mail on or off is read per request (env), never baked in at build time.
export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage() {
  const services = servicesFromEnv(process.env);
  if (services.mail === "off") notFound();
  return <ForgotPasswordForm turnstileSiteKey={services.captcha?.siteKey ?? null} />;
}
