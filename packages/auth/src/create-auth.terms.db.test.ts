// Sign-up needs the current terms version (0.8.10.5 D4), over the real dev database, for the browser's POST and for
// `auth.api.signUpEmail`; the stamp writes version and time, and no request can set the columns itself.

import { createDb } from "@liminal-bloom/db";
import * as authSchema from "@liminal-bloom/db/auth-schema";
import { servicesFromEnv } from "@liminal-bloom/services/config";
import { eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { createAuth } from "./create-auth";
import { userFields } from "./fields";
import { TERMS_VERSION } from "./terms";

const db = createDb(process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL!, authSchema);
const TAG = `ct-${Date.now().toString(36)}`;
const ORIGIN = "http://localhost:3000";
const emailFor = (name: string) => `${TAG}-${name}@example.test`;
const limiter = { limit: async () => ({ ok: true, retryAfterMs: 0 }), peek: async () => ({ ok: true, retryAfterMs: 0 }) };

const auth = createAuth({
  db,
  schema: authSchema,
  baseURL: ORIGIN,
  secret: "test-secret-test-secret-test-secret-1234",
  services: servicesFromEnv({ BETTER_AUTH_URL: ORIGIN }),
  mailer: { mode: "off", send: async () => ({ sent: true }) },
  limiter,
  user: { additionalFields: userFields },
  session: { additionalFields: {} },
});

const post = (body: Record<string, unknown>) =>
  auth.handler(new Request(`${ORIGIN}/api/auth/sign-up/email`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ password: "correct horse battery", name: "T", ...body }) }));
const row = async (email: string) => (await db.select().from(authSchema.user).where(eq(authSchema.user.email, email)))[0];

afterAll(async () => {
  await db.delete(authSchema.user).where(like(authSchema.user.email, `${TAG}-%`));
});

describe("sign-up and the terms", () => {
  it("refuses a request with no acceptTerms: 400 TERMS_REQUIRED and no user row", async () => {
    const res = await post({ email: emailFor("none") });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("TERMS_REQUIRED");
    expect(await row(emailFor("none"))).toBeUndefined();
  });

  it("refuses an old version: 400 TERMS_CHANGED and no user row", async () => {
    const res = await post({ email: emailFor("old"), acceptTerms: "2020-01-01" });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("TERMS_CHANGED");
    expect(body.message).toBe("The terms changed. Reload the page.");
    expect(await row(emailFor("old"))).toBeUndefined();
  });

  it("refuses the server call too", async () => {
    await expect(auth.api.signUpEmail({ body: { email: emailFor("api"), password: "correct horse battery", name: "T" } })).rejects.toMatchObject({ body: { code: "TERMS_REQUIRED" } });
    expect(await row(emailFor("api"))).toBeUndefined();
  });

  it("accepts the current version and stamps the version and a time on the user", async () => {
    const before = Date.now();
    const res = await post({ email: emailFor("ok"), acceptTerms: TERMS_VERSION });
    expect(res.status).toBe(200);
    const made = await row(emailFor("ok"));
    expect(made.termsVersion).toBe(TERMS_VERSION);
    expect(made.termsAcceptedAt!.getTime()).toBeGreaterThan(before - 60_000);
  });

  it("a browser cannot write the columns itself", async () => {
    const res = await post({ email: emailFor("direct"), acceptTerms: TERMS_VERSION, termsVersion: "1999-01-01" });
    expect(res.status).toBe(400);
    expect(await row(emailFor("direct"))).toBeUndefined();
  });
});
