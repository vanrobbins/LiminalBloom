// Vercel's daily cron (vercel.json): deletes what the privacy policy says is gone by now, then retries store leftovers.
// Vercel calls it with `Authorization: Bearer $CRON_SECRET`. No secret set = 503 (off); a wrong one = 401. Logs counts only.

import { createHash, timingSafeEqual } from "node:crypto";

import { runRetention } from "@/lib/retention/run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Constant-time compare of two strings of any length (hashed first so the lengths match). */
function sameSecret(given: string, wanted: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(wanted).digest();
  return timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const wanted = process.env.CRON_SECRET;
  if (!wanted) return Response.json({ error: "Not set up" }, { status: 503 });
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!sameSecret(given, wanted)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const result = await runRetention();
  console.log("retention", JSON.stringify(result));
  return Response.json(result);
}
