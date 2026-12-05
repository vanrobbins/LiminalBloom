"use server";

// Send the confirmation link again (0.8.4 spec 4.1). Called from the sign-up "check your email" state (no session yet),
// /verify-email and Account (a session). The address is the session's when there is one; otherwise the one typed, which
// is safe because Better Auth answers the same whether or not it has an account and the limit below counts per address.

import { isIP } from "node:net";

import { appRules } from "@liminal-bloom/services/limits";
import { headers } from "next/headers";
import { z } from "zod";

import { auth, limiter } from "@/lib/auth";
import { safeReturnTarget } from "@/lib/return-path";

// The caller's IP the way Better Auth derives it (default options): x-forwarded-for, trusted only when it holds one valid address.
function requestIp(requestHeaders: Headers): string | null {
  const value = requestHeaders.get("x-forwarded-for")?.trim();
  if (!value || value.includes(",") || !isIP(value)) return null;
  return value.toLowerCase();
}

export type SendLinkResult = { status: "sent" | "confirmed" | "failed" } | { status: "limited"; retryAfterSec: number };

export async function sendConfirmLink(email: unknown, next?: unknown): Promise<SendLinkResult> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  const address = session ? session.user.email : z.string().trim().email().max(320).safeParse(email);
  if (typeof address !== "string" && !address.success) return { status: "failed" };
  const to = (typeof address === "string" ? address : address.data).toLowerCase();

  // Signed out: also per IP, since this action skips Better Auth's HTTP per-IP rule and one address per call would burn the daily mail cap.
  // With no usable IP the limit is skipped outside production and in e2e (every request there is local), and shared in production.
  if (!session) {
    const ip = requestIp(requestHeaders);
    if (ip || (process.env.NODE_ENV === "production" && process.env.E2E !== "1")) {
      const hour = await limiter.limit(`ip:${ip ?? "unknown"}`, appRules.sendLinkIpHour);
      if (!hour.ok) return { status: "limited", retryAfterSec: Math.max(1, Math.ceil(hour.retryAfterMs / 1000)) };
    }
  }

  // Per person: 1 a minute, 5 a day. Counted before the send so a refused call sends nothing.
  const key = session ? `user:${session.user.id}` : `email:${to}`;
  const minute = await limiter.limit(key, appRules.sendLinkMinute);
  if (!minute.ok) return { status: "limited", retryAfterSec: Math.max(1, Math.ceil(minute.retryAfterMs / 1000)) };
  const day = await limiter.limit(key, appRules.sendLinkDay);
  if (!day.ok) return { status: "limited", retryAfterSec: Math.max(1, Math.ceil(day.retryAfterMs / 1000)) };

  // After the link is followed, sign in (the link never signs in), then come back to `next` when it is safe.
  const target = safeReturnTarget(typeof next === "string" ? next : null, process.env.SCHEDULE_APP_URL ?? null);
  const callbackURL = `/sign-in?confirmed=1${target ? `&next=${encodeURIComponent(target.href)}` : ""}`;
  try {
    await auth.api.sendVerificationEmail({ body: { email: to, callbackURL }, headers: requestHeaders });
    return { status: "sent" };
  } catch (error) {
    if ((error as { body?: { code?: string } }).body?.code === "EMAIL_ALREADY_VERIFIED") return { status: "confirmed" };
    console.error("send confirm link failed", error);
    return { status: "failed" };
  }
}
