"use server";

// Agreeing to the current terms (0.8.10.5): writes the version and time for the signed-in person, once, then returns
// them to where they were headed (a path on this site, or the schedule app's own origin; anything else is Home).

import { redirect } from "next/navigation";

import { requireAccountHolder } from "@/lib/current-member";
import { agreeToCurrentTerms } from "@/lib/legal/agree";
import { safeReturnTarget } from "@/lib/return-path";

export async function agreeAction(formData: FormData): Promise<void> {
  const person = await requireAccountHolder();
  await agreeToCurrentTerms(person.id);
  const asked = formData.get("next");
  const target = safeReturnTarget(typeof asked === "string" ? asked : null, process.env.SCHEDULE_APP_URL);
  // Never back to /agree itself.
  redirect(target && !/^\/agree(?:[/?#]|$)/.test(target.href) ? target.href : "/home");
}
