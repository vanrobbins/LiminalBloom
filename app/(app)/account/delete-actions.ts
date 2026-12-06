"use server";

// Delete account (0.8.10.5): the one account-level destroyer. For the signed-in person only, whether or not they have agreed to
// the current terms (the /agree page offers it), so the guard is requireAccountHolder. Every check is in
// lib/account/delete-flow.ts; after the commit the cookies are cleared and the "account deleted" mail goes out in the background.

import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";

import { accountDeleted } from "@liminal-bloom/services/mail-templates";

import { ACCOUNT_DELETE_TEXT, type DeleteAccountReply } from "@/lib/account/delete-rules";
import { confirmedAccountDelete } from "@/lib/account/delete-flow";
import { auth, mailer } from "@/lib/auth";
import { applyAuthCookies } from "@/lib/auth-cookies";
import { requireAccountHolder } from "@/lib/current-member";

const refused = (message: string): DeleteAccountReply => ({ status: "refused", message });

export async function deleteAccountAction(typedEmail: unknown, password: unknown, code?: unknown): Promise<DeleteAccountReply> {
  const person = await requireAccountHolder();
  const input = z.tuple([z.string().max(320), z.string().max(500), z.string().max(20).optional()]).safeParse([typedEmail, password, code]);
  if (!input.success) return refused(ACCOUNT_DELETE_TEXT.input);
  const requestHeaders = await headers();
  const reply = await confirmedAccountDelete({ userId: person.id, email: person.email, typedEmail: input.data[0], password: input.data[1], code: input.data[2], headers: requestHeaders });
  if (reply.status !== "deleted") return reply;
  // The session went with the account; this ends the cookies too (Better Auth also expires the host-only twins). Nothing here may fail the answer.
  try {
    const out = await auth.api.signOut({ headers: requestHeaders, returnHeaders: true });
    await applyAuthCookies(out.headers);
  } catch (error) {
    console.warn("Delete account: cookies not cleared", error instanceof Error ? error.message : error);
  }
  after(async () => {
    const result = await mailer.send(accountDeleted({ to: person.email }));
    if (!result.sent) console.warn(`Delete account: mail not sent (${result.reason})`);
  });
  return reply;
}
