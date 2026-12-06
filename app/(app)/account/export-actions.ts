"use server";

// Download my data (0.8.10.5): the signed-in person's own export, as JSON text for the browser to save. The password comes first
// (a typo is the password counter's, not the export's), then 3 a day. Like Delete account it is offered on /agree to a person who has
// not agreed yet, so the guard is requireAccountHolder. Nothing here takes a user id from the browser.

import { appRules } from "@liminal-bloom/services/limits";
import { headers } from "next/headers";
import { z } from "zod";

import { exportMyData } from "@/lib/account/export";
import { limiter } from "@/lib/auth";
import { requireAccountHolder } from "@/lib/current-member";
import { checkPassword } from "@/lib/stores/check-password";

export type ExportReply = { status: "ok"; filename: string; json: string } | { status: "refused"; message: string };

const EXPORT_TEXT = {
  input: "Type your password.",
  password: "That password isn't right.",
  locked: "Too many wrong tries. Wait a few minutes and try again.",
  tooMany: "You can download your data 3 times a day. Try again tomorrow.",
  failed: "That didn't work. Try again.",
} as const;

export async function downloadMyDataAction(password: unknown): Promise<ExportReply> {
  const person = await requireAccountHolder();
  const input = z.string().min(1).max(500).safeParse(password);
  if (!input.success) return { status: "refused", message: EXPORT_TEXT.input };
  const check = await checkPassword(await headers(), person.id, input.data);
  if (check === "locked") return { status: "refused", message: EXPORT_TEXT.locked };
  if (check === "password") return { status: "refused", message: EXPORT_TEXT.password };
  if (check !== "ok") return { status: "refused", message: EXPORT_TEXT.failed };
  if (!(await limiter.limit(`data-export:${person.id}`, appRules.dataExportDay)).ok) return { status: "refused", message: EXPORT_TEXT.tooMany };
  const data = await exportMyData(person.id);
  return { status: "ok", filename: `liminal-bloom-${data.exportedAt.slice(0, 10)}.json`, json: JSON.stringify(data, null, 2) };
}
