// createAuth over the real dev database with a fake mailer, driven through `auth.handler` like the browser
// (0.8.4 spec 10). Every account it makes is deleted afterwards.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { createDb } from "@liminal-bloom/db";
import * as authSchema from "@liminal-bloom/db/auth-schema";
import { servicesFromEnv } from "@liminal-bloom/services/config";
import type { Mail, Mailer } from "@liminal-bloom/services/mail";
import { like } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createAuth } from "./create-auth";
import { ACCEPT_TERMS } from "./terms";

const db = createDb(process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL!, authSchema);
const TAG = `ca-${Date.now().toString(36)}`;
const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct horse battery";
const emailFor = (name: string) => `${TAG}-${name}@example.test`;

const mails: Mail[] = [];
const verified: string[] = [];
const fakeMailer = (mode: Mailer["mode"]): Mailer => ({ mode, send: async (mail) => (mails.push(mail), { sent: true }) });
const limiter = { limit: async () => ({ ok: true, retryAfterMs: 0 }), peek: async () => ({ ok: true, retryAfterMs: 0 }) };

const KEYS = { RESEND_API_KEY: "k", MAIL_FROM: "Liminal Bloom <hi@example.test>" };

function make(env: Record<string, string>, mode: Mailer["mode"], extra: { captchaVerifyURL?: string; backgroundTask?: (p: Promise<unknown>) => void; mailer?: Mailer } = {}) {
  return createAuth({
    db,
    schema: authSchema,
    baseURL: ORIGIN,
    secret: "test-secret-test-secret-test-secret-1234",
    services: servicesFromEnv({ BETTER_AUTH_URL: ORIGIN, ...env }),
    mailer: extra.mailer ?? fakeMailer(mode),
    limiter,
    user: { additionalFields: {} },
    session: { additionalFields: {} },
    onEmailVerified: async (user) => void verified.push(user.email),
    ...extra,
  });
}

const call = (auth: ReturnType<typeof make>, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method,
      headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

const signUp = (auth: ReturnType<typeof make>, name: string, headers: Record<string, string> = {}) =>
  call(auth, "POST", "/sign-up/email", { email: emailFor(name), password: PASSWORD, name, ...ACCEPT_TERMS }, headers);

beforeEach(() => {
  mails.length = 0;
  verified.length = 0;
});
afterAll(async () => {
  await db.delete(authSchema.user).where(like(authSchema.user.email, `${TAG}-%`));
});

describe("resend mode", () => {
  const auth = make(KEYS, "resend");

  it("the confirmation link is sent in the background when the host has one, so the response never waits on the mail", async () => {
    await signUp(make(KEYS, "resend"), "bg");
    mails.length = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const handed: Promise<unknown>[] = [];
    const slow: Mailer = { mode: "resend", send: async (mail) => (await gate, mails.push(mail), { sent: true }) };
    const bgAuth = make(KEYS, "resend", { backgroundTask: (p) => void handed.push(p), mailer: slow });
    const res = await Promise.race([
      call(bgAuth, "POST", "/send-verification-email", { email: emailFor("bg"), callbackURL: "/sign-in?confirmed=1" }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
    ]);
    expect(res).not.toBeNull();
    expect(mails).toHaveLength(0);
    release();
    await Promise.all(handed);
    expect(mails.map((m) => m.kind)).toEqual(["verify"]);
  });

  it("sign-up makes no session and sends one mail; a duplicate answers the same and sends none", async () => {
    const first = await signUp(auth, "a");
    expect(first.status).toBe(200);
    expect((await first.json()).token).toBeNull();
    expect(first.headers.get("set-cookie")).toBeNull();
    expect(mails.map((m) => m.kind)).toEqual(["verify"]);

    const again = await signUp(auth, "a");
    expect(again.status).toBe(200);
    expect((await again.json()).token).toBeNull();
    expect(mails).toHaveLength(1);
  });

  it("sign-in unconfirmed is 403 with a fresh mail; the link confirms, runs onEmailVerified once and opens no session", async () => {
    await signUp(auth, "b");
    mails.length = 0;
    const refused = await call(auth, "POST", "/sign-in/email", { email: emailFor("b"), password: PASSWORD });
    expect(refused.status).toBe(403);
    expect(mails).toHaveLength(1);
    expect(new URL(mails[0].url!).searchParams.get("callbackURL")).toBe("/sign-in?confirmed=1");

    const link = await auth.handler(new Request(mails[0].url!));
    expect(link.status).toBe(302);
    expect(link.headers.get("set-cookie")).toBeNull();
    expect(verified).toEqual([emailFor("b")]);
    await auth.handler(new Request(mails[0].url!));
    expect(verified).toHaveLength(1);

    const ok = await call(auth, "POST", "/sign-in/email", { email: emailFor("b"), password: PASSWORD });
    expect(ok.status).toBe(200);
  });

  it("reset: the mailed link leads to a new password that works", async () => {
    await signUp(auth, "c");
    const link0 = await auth.handler(new Request(mails[0].url!));
    expect(link0.status).toBe(302);
    mails.length = 0;
    expect((await call(auth, "POST", "/request-password-reset", { email: emailFor("c"), redirectTo: "/reset-password" })).status).toBe(200);
    expect(mails.map((m) => m.kind)).toEqual(["reset"]);
    const hop = await auth.handler(new Request(mails[0].url!));
    const token = new URL(hop.headers.get("location")!, ORIGIN).searchParams.get("token")!;
    expect((await call(auth, "POST", "/reset-password", { token, newPassword: "a brand new passphrase" })).status).toBe(200);
    expect((await call(auth, "POST", "/sign-in/email", { email: emailFor("c"), password: "a brand new passphrase" })).status).toBe(200);
  });
});

describe("outbox and off modes", () => {
  it("outbox mode signs in at sign-up", async () => {
    const auth = make({ E2E: "1" }, "outbox");
    const response = await signUp(auth, "d");
    expect((await response.json()).token).not.toBeNull();
  });

  it("off mode signs in at sign-up and sends nothing", async () => {
    const auth = make({}, "off");
    const response = await signUp(auth, "e");
    expect((await response.json()).token).not.toBeNull();
    expect(mails).toHaveLength(0);
  });
});

describe("captcha on", () => {
  let server: Server;
  let url: string;
  beforeEach(async () => {
    if (server) return;
    server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk) => (body += chunk));
      request.on("end", () => {
        const token = JSON.parse(body).response;
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify(token === "good" ? { success: true, action: "sign-up" } : token === "other" ? { success: true, action: "reset" } : { success: false }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server?.close());

  it("missing header 400, good token 200, bad token 403, wrong action 403", async () => {
    const auth = make({ TURNSTILE_SITE_KEY: "s", TURNSTILE_SECRET_KEY: "k" }, "off", { captchaVerifyURL: url });
    expect((await signUp(auth, "f")).status).toBe(400);
    expect((await signUp(auth, "f", { "x-captcha-response": "bad" })).status).toBe(403);
    expect((await signUp(auth, "f", { "x-captcha-response": "other" })).status).toBe(403);
    expect((await signUp(auth, "f", { "x-captcha-response": "good" })).status).toBe(200);
  });
});

describe("sign-out with a cookie domain", () => {
  it("expires the host-only twins of the session cookies", async () => {
    const auth = make({ AUTH_COOKIE_DOMAIN: "localhost" }, "off");
    const up = await signUp(auth, "g");
    const cookie = up.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const out = await call(auth, "POST", "/sign-out", {}, { cookie });
    const expired = out.headers.getSetCookie().filter((c) => /Max-Age=0/i.test(c) && !/Domain=/i.test(c));
    expect(expired.some((c) => c.startsWith("better-auth.session_token="))).toBe(true);
  });
});
