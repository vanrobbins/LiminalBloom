// /reset-password: the link from the reset mail lands here with `?token=` (Better Auth's callback). A bad or used
// link comes back as `?error=…`. Off while mail is off (0.8.4 spec 4.2).

import { notFound } from "next/navigation";
import { servicesFromEnv } from "@liminal-bloom/services/config";

import { ResetPasswordForm } from "./form";

// Mail on or off is read per request (env), never baked in at build time.
export const dynamic = "force-dynamic";

type Param = string | string[] | undefined;

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: Param; error?: Param }> }) {
  const services = servicesFromEnv(process.env);
  if (services.mail === "off") notFound();
  const { token, error } = await searchParams;
  return <ResetPasswordForm token={typeof token === "string" && token !== "" ? token : null} linkError={error !== undefined} />;
}
