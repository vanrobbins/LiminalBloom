// The emailed sign-in code over the real dev database (0.8.4 spec 10): it finishes a sign-in, but createAuth
// strips `trustDevice` so no 30-day trust cookie is set, and the server never marks it a second factor.

import { createDb } from "@liminal-bloom/db";
import * as authSchema from "@liminal-bloom/db/auth-schema";
import { servicesFromEnv } from "@liminal-bloom/services/config";
import type { Mail } from "@liminal-bloom/services/mail";
import { eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { createAuth } from "./create-auth";
import { ACCEPT_TERMS } from "./terms";

const db = createDb(
  process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL!,
  authSchema,
);
const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct horse battery";
const TAG = `otp-${Date.now().toString(36)}`;
const mails: Mail[] = [];

const auth = createAuth({
  db,
  schema: authSchema,
  baseURL: ORIGIN,
  secret: "test-secret-test-secret-test-secret-1234",
  services: servicesFromEnv({ BETTER_AUTH_URL: ORIGIN, E2E: "1" }),
  mailer: {
    mode: "outbox",
    send: async (mail) => (mails.push(mail), { sent: true }),
  },
  limiter: { limit: async () => ({ ok: true, retryAfterMs: 0 }), peek: async () => ({ ok: true, retryAfterMs: 0 }) },
  user: { additionalFields: {} },
  session: { additionalFields: {} },
});

const call = (path: string, body: unknown, cookie = "") =>
  auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, cookie },
      body: JSON.stringify(body),
    }),
  );
const cookiesOf = (response: Response) =>
  response.headers.getSetCookie().map((c) => c.split(";")[0]);

afterAll(async () => {
  await db
    .delete(authSchema.user)
    .where(like(authSchema.user.email, `${TAG}-%`));
});

describe("emailed sign-in code", () => {
  it("signs in, sets no trust-device cookie even when trustDevice is posted", async () => {
    const email = `${TAG}-a@example.test`;
    const up = await call("/sign-up/email", {
      email,
      password: PASSWORD,
      name: "Otp",
      ...ACCEPT_TERMS,
    });
    const userId = (await up.json()).user.id as string;
    await db
      .insert(authSchema.twoFactor)
      .values({ id: `${TAG}-tf`, secret: "x", backupCodes: "x", userId });
    await db
      .update(authSchema.user)
      .set({ twoFactorEnabled: true })
      .where(eq(authSchema.user.id, userId));

    const signIn = await call("/sign-in/email", { email, password: PASSWORD });
    expect((await signIn.json()).twoFactorRedirect).toBe(true);
    const challenge = cookiesOf(signIn).join("; ");

    expect((await call("/two-factor/send-otp", {}, challenge)).status).toBe(
      200,
    );
    const code = /sign-in code is (\d+)/.exec(
      mails.find((m) => m.kind === "sign-in-code")!.text,
    )![1];

    const verified = await call(
      "/two-factor/verify-otp",
      { code, trustDevice: true },
      challenge,
    );
    expect(verified.status).toBe(200);
    const names = cookiesOf(verified).map((c) => c.split("=")[0]);
    expect(names.some((n) => n.includes("session_token"))).toBe(true);
    expect(names.some((n) => n.includes("trust_device"))).toBe(false);
    const sessions = await db
      .select()
      .from(authSchema.session)
      .where(eq(authSchema.session.userId, userId));
    expect(sessions.length).toBeGreaterThan(0);
  });
});
