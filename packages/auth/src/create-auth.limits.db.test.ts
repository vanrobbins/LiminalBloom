// The per-account password sign-in limit (v0.8.4c A1) over the real dev database: it counts every attempt for an
// email (case and spaces ignored), answers the same for an account that does not exist, and is the e2e-relaxed
// number in outbox mode.

import { createDb } from "@liminal-bloom/db";
import * as authSchema from "@liminal-bloom/db/auth-schema";
import { servicesFromEnv } from "@liminal-bloom/services/config";
import { like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { createAuth } from "./create-auth";

const db = createDb(process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL!, authSchema);
/** A counting limiter (the real memory one is `server-only`): `max` hits per key and rule, then refuses. */
function countingLimiter() {
  const counts = new Map<string, number>();
  return {
    limit: async (key: string, rule: { name: string; max: number }) => {
      const id = `${rule.name}:${key}`;
      const n = (counts.get(id) ?? 0) + 1;
      counts.set(id, n);
      return { ok: n <= rule.max, retryAfterMs: 1000 };
    },
  };
}
const TAG = `cal-${Date.now().toString(36)}`;
const ORIGIN = "http://localhost:3000";

function make(env: Record<string, string>) {
  return createAuth({
    db,
    schema: authSchema,
    baseURL: ORIGIN,
    secret: "test-secret-test-secret-test-secret-1234",
    services: servicesFromEnv({ BETTER_AUTH_URL: ORIGIN, ...env }),
    mailer: { mode: "off", send: async () => ({ sent: true }) },
    limiter: countingLimiter(),
    user: { additionalFields: {} },
    session: { additionalFields: {} },
  });
}

const signIn = (auth: ReturnType<typeof make>, email: string) =>
  auth.handler(
    new Request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, password: "wrong password here" }),
    }),
  );

afterAll(async () => {
  await db.delete(authSchema.user).where(like(authSchema.user.email, `${TAG}-%`));
});

describe("sign-in per account", () => {
  it("refuses the 11th try for one email in any case, for an account that exists or not, with the same status", async () => {
    const auth = make({});
    const real = `${TAG}-real@example.test`;
    await auth.handler(
      new Request(`${ORIGIN}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ email: real, password: "correct horse battery", name: "Real" }),
      }),
    );
    for (const email of [real, `${TAG}-ghost@example.test`]) {
      for (let i = 0; i < 10; i++) expect((await signIn(auth, i % 2 ? email.toUpperCase() : email)).status).toBe(401);
      expect((await signIn(auth, email)).status).toBe(429);
    }
  });

  it("is relaxed in the e2e outbox mode", async () => {
    const auth = make({ E2E: "1" });
    const email = `${TAG}-e2e@example.test`;
    for (let i = 0; i < 15; i++) expect((await signIn(auth, email)).status).not.toBe(429);
  });
});
