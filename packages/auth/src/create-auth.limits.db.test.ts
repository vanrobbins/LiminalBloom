// The per-email password sign-in limits (v0.8.4c A1) over the real dev database: only FAILED sign-ins count, per
// email+IP (10) and per email across IPs (100); a success never counts; the refusal is the same for an account that
// does not exist; the e2e outbox mode is relaxed.

import { createDb } from "@liminal-bloom/db";
import * as authSchema from "@liminal-bloom/db/auth-schema";
import { servicesFromEnv } from "@liminal-bloom/services/config";
import { like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { createAuth } from "./create-auth";
import { ACCEPT_TERMS } from "./terms";

const db = createDb(process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL!, authSchema);
/** A counting limiter (the real memory one is `server-only`): `max` hits per key and rule, then refuses. */
function countingLimiter() {
  const counts = new Map<string, number>();
  const id = (key: string, rule: { name: string }) => `${rule.name}:${key}`;
  return {
    limit: async (key: string, rule: { name: string; max: number }) => {
      const n = (counts.get(id(key, rule)) ?? 0) + 1;
      counts.set(id(key, rule), n);
      return { ok: n <= rule.max, retryAfterMs: 1000 };
    },
    peek: async (key: string, rule: { name: string; max: number }) => ({ ok: (counts.get(id(key, rule)) ?? 0) < rule.max, retryAfterMs: 1000 }),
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

const signIn = (auth: ReturnType<typeof make>, email: string, opts: { ip?: string; password?: string } = {}) =>
  auth.handler(
    new Request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": opts.ip ?? "10.0.0.1" },
      body: JSON.stringify({ email, password: opts.password ?? "wrong password here" }),
    }),
  );

const GOOD = "correct horse battery";
async function signUp(auth: ReturnType<typeof make>, email: string) {
  await auth.handler(
    new Request(`${ORIGIN}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": "10.9.9.9" },
      body: JSON.stringify({ email, password: GOOD, name: "Real", ...ACCEPT_TERMS }),
    }),
  );
}

afterAll(async () => {
  await db.delete(authSchema.user).where(like(authSchema.user.email, `${TAG}-%`));
});

describe("sign-in failures per email", () => {
  it("refuses the 11th try from one IP for one email in any case, for an account that exists or not, with the same status", async () => {
    const auth = make({});
    const real = `${TAG}-real@example.test`;
    await signUp(auth, real);
    for (const email of [real, `${TAG}-ghost@example.test`]) {
      for (let i = 0; i < 10; i++) expect((await signIn(auth, i % 2 ? email.toUpperCase() : email)).status).toBe(401);
      expect((await signIn(auth, email)).status).toBe(429);
    }
  });

  it("does not let one IP lock the account out for another IP, or for the owner's right password", async () => {
    const auth = make({});
    const email = `${TAG}-victim@example.test`;
    await signUp(auth, email);
    for (let i = 0; i < 10; i++) await signIn(auth, email, { ip: "10.1.1.1" });
    expect((await signIn(auth, email, { ip: "10.1.1.1" })).status).toBe(429);
    expect((await signIn(auth, email, { ip: "10.2.2.2", password: GOOD })).status).toBe(200);
  });

  it("does not count successful sign-ins", async () => {
    const auth = make({});
    const email = `${TAG}-ok@example.test`;
    await signUp(auth, email);
    for (let i = 0; i < 12; i++) expect((await signIn(auth, email, { password: GOOD })).status).toBe(200);
    expect((await signIn(auth, email)).status).toBe(401);
  }, 60_000);

  it("stops guesses spread over many IPs: the 101st failure for one email is refused from a fresh IP", async () => {
    const auth = make({});
    const email = `${TAG}-spread@example.test`;
    for (let i = 0; i < 100; i++) expect((await signIn(auth, email, { ip: `10.3.${Math.floor(i / 5)}.${i % 5}` })).status).toBe(401);
    expect((await signIn(auth, email, { ip: "10.4.4.4" })).status).toBe(429);
  }, 120_000);

  it("is relaxed in the e2e outbox mode", async () => {
    const auth = make({ E2E: "1" });
    const email = `${TAG}-e2e@example.test`;
    for (let i = 0; i < 15; i++) expect((await signIn(auth, email)).status).not.toBe(429);
  });
});
