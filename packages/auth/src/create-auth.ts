// The Better Auth policy both apps apply identically (0.8.4 spec 3.2): email verification, reset, the emailed
// sign-in code, Turnstile, rate limits, cookie domain, and one composed `hooks`. The app adds what only it has
// (organization, passkey, its tables' fields, hooks). No `server-only` anywhere in this file's imports: the
// Better Auth CLI loads lib/auth.ts outside Next.js, where that throws. The mailer and limiter arrive as
// objects the app built (lazily, in lib/auth.ts).

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";
import type { DBFieldAttribute } from "better-auth/db";
import { APIError, createAuthMiddleware, getAuthoritativeSessionFromCtx } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { captchaPlugins } from "@liminal-bloom/services/captcha";
import type { ServicesConfig } from "@liminal-bloom/services/config";
import type { Limiter } from "@liminal-bloom/services/limits";
import { betterAuthStorage } from "@liminal-bloom/services/limit-storage";
import { appRules, authRules, signInFailRules } from "@liminal-bloom/services/limit-rules";
import type { Mailer } from "@liminal-bloom/services/mail";
import { resetPassword, signInCode, verifyEmail } from "@liminal-bloom/services/mail-templates";

import { closedPaths } from "./closed-paths";
import { termsFields } from "./fields";
import { TERMS_VERSION } from "./terms";
import { refuseSessionOnSignInPath } from "./sign-in-only";

type BeforeContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];
type VerifiedUser = { id: string; email: string; name?: string | null };

type Fields = Record<string, DBFieldAttribute>;

export type CreateAuthOptions<P extends BetterAuthPlugin[], U extends Fields, S extends Fields> = {
  db: Parameters<typeof drizzleAdapter>[0];
  schema: Record<string, unknown>;
  baseURL: string | undefined;
  secret: string | undefined;
  services: ServicesConfig;
  mailer: Mailer;
  limiter: Limiter;
  /** After the confirmation link is followed for the first time. A throw is logged, never shown. */
  onEmailVerified?: (user: VerifiedUser) => Promise<void>;
  /** App-only plugins (organization, passkey); they go after twoFactor and captcha. */
  plugins?: P;
  /** The app's own `hooks.before` as a plain handler (Better Auth takes one middleware, composed here). */
  hooks?: { before?: (ctx: BeforeContext) => Promise<unknown> };
  databaseHooks?: BetterAuthOptions["databaseHooks"];
  user: { additionalFields: U };
  session: { additionalFields: S };
  /** Tests only: a local stand-in for Cloudflare's siteverify. Production never sets it. */
  captchaVerifyURL?: string;
  /** Better Auth limits only in production by default; tests turn it on. */
  rateLimitEnabled?: boolean;
  /** Run mail after the response (`(p) => after(p)` from next/server); unset in tests and the CLI, where it is awaited. */
  backgroundTask?: (promise: Promise<unknown>) => void;
};

// Cookies written before AUTH_COOKIE_DOMAIN was set have no Domain; Better Auth's sign-out expires only the
// Domain= ones, so the host-only twins (and their still-valid session) would survive. E0 finding 7.
const HOST_ONLY_COOKIES = ["session_token", "session_data", "dont_remember"];

export function createAuth<P extends BetterAuthPlugin[] = [], U extends Fields = Fields, S extends Fields = Fields>(options: CreateAuthOptions<P, U, S>) {
  const { services, mailer } = options;
  const mailOn = services.mail !== "off";
  const send = async (mail: Parameters<Mailer["send"]>[0]) => {
    const result = await mailer.send(mail);
    if (!result.sent) console.error(`Mail not sent (${mail.kind}): ${result.reason}`);
  };

  const failRules = signInFailRules(services.mail);
  /** The client address as Better Auth's own rate limit reads it: first `x-forwarded-for` hop, else `x-real-ip`. */
  const clientIp = (ctx: BeforeContext) => (ctx.headers?.get("x-forwarded-for")?.split(",")[0] ?? ctx.headers?.get("x-real-ip") ?? "unknown").trim();
  const signInKeys = (ctx: BeforeContext, email: string) => {
    const normal = email.trim().toLowerCase();
    return { tight: `${normal}|${clientIp(ctx)}`, loose: normal };
  };

  /** Who a verify-totp request is for: its session, else the user the signed two-factor cookie points to. */
  async function totpUserId(ctx: BeforeContext): Promise<string | undefined> {
    const found = await getAuthoritativeSessionFromCtx(ctx);
    if (found) return found.user.id;
    const cookie = ctx.context.createAuthCookie("two_factor");
    const signed = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
    if (!signed) return undefined;
    const pending = await ctx.context.internalAdapter.findVerificationValue(signed);
    return pending && new Date(pending.expiresAt).getTime() > Date.now() ? pending.value : undefined;
  }

  const before = createAuthMiddleware(async (ctx) => {
    await refuseSessionOnSignInPath(ctx);
    // A1: password sign-in per account, beside Better Auth's per-IP rule. Only failed sign-ins count (the after hook),
    // so posting a victim's email from elsewhere cannot lock them out; this only refuses once a rule is used up. The
    // answer is the same whether or not the account exists.
    const posted = ctx.body as Record<string, unknown> | undefined;
    if (ctx.path === "/sign-in/email" && typeof posted?.email === "string") {
      const keys = signInKeys(ctx, posted.email);
      const checks = [await options.limiter.peek(keys.tight, failRules.tight), await options.limiter.peek(keys.loose, failRules.loose)];
      const refused = checks.find((check) => !check.ok);
      if (refused) {
        throw new APIError("TOO_MANY_REQUESTS", { message: "Too many requests. Please try again later." }, { "X-Retry-After": String(Math.ceil(refused.retryAfterMs / 1000)) });
      }
    }
    // 0.8.10.5: no account without agreeing to the current terms, for the browser and for `auth.api.signUpEmail` alike (this
    // hook sees both). The key is ignored by Better Auth's own sign-up, so it never reaches the user row.
    if (ctx.path === "/sign-up/email") {
      const agreed = posted?.acceptTerms;
      if (typeof agreed !== "string" || agreed === "") throw new APIError("BAD_REQUEST", { message: "Agree to the Terms and the Privacy Policy to create an account.", code: "TERMS_REQUIRED" });
      if (agreed !== TERMS_VERSION) throw new APIError("BAD_REQUEST", { message: "The terms changed. Reload the page.", code: "TERMS_CHANGED" });
    }
    // A4: an authenticator code works once. This hook sees every verify-totp call, the browser's and the app's own
    // (step-up, turn-off, passkey changes call `auth.api.verifyTOTP`). A code is marked used only after a verify
    // SUCCEEDS (the after hook), so a wrong code is never burned; here a code already marked used is refused like a wrong one.
    if (ctx.path === "/two-factor/verify-totp" && typeof posted?.code === "string") {
      const userId = await totpUserId(ctx);
      if (userId && !(await options.limiter.peek(`${userId}:${posted.code.trim()}`, appRules.totpUsed)).ok) {
        throw new APIError("UNAUTHORIZED", { message: "Invalid code", code: "INVALID_CODE" });
      }
    }
    // Better Auth honours `trustDevice` on the emailed code and would set a 30-day cookie; the email path never offers it.
    let stripped: { context: unknown } | undefined;
    const body = ctx.body as Record<string, unknown> | undefined;
    if (ctx.path === "/two-factor/verify-otp" && body?.trustDevice) stripped = { context: { ...ctx, body: { ...body, trustDevice: false } } };
    const app = await options.hooks?.before?.(ctx);
    return stripped ?? (app as undefined);
  });

  const after = createAuthMiddleware(async (ctx) => {
    const failed = ctx.context.returned instanceof APIError;
    const sent = ctx.body as Record<string, unknown> | undefined;
    // A1: a failed password sign-in counts against both rules. A success (including one that goes on to ask for 2FA) does not.
    if (ctx.path === "/sign-in/email" && failed && typeof sent?.email === "string") {
      const keys = signInKeys(ctx, sent.email);
      await options.limiter.limit(keys.tight, failRules.tight);
      await options.limiter.limit(keys.loose, failRules.loose);
    }
    // A4: a verified authenticator code is burned now, not before the check, so a typo can be retried with the right code.
    if (ctx.path === "/two-factor/verify-totp" && !failed && typeof sent?.code === "string") {
      const userId = (ctx.context.returned as { user?: { id?: string } } | undefined)?.user?.id;
      if (userId) await options.limiter.limit(`${userId}:${sent.code.trim()}`, appRules.totpUsed);
    }
    if (ctx.path !== "/sign-out" || !services.cookieDomain) return;
    const prefix = (ctx.context.options.advanced?.cookiePrefix ?? "better-auth") + ".";
    for (const name of HOST_ONLY_COOKIES) {
      ctx.setCookie(`${prefix}${name}`, "", { maxAge: 0, path: "/", httpOnly: true, sameSite: "lax" });
      ctx.setCookie(`__Secure-${prefix}${name}`, "", { maxAge: 0, path: "/", secure: true, httpOnly: true, sameSite: "lax" });
    }
  });

  return betterAuth({
    disabledPaths: closedPaths({ emailCodes: mailOn }),
    hooks: { before, after },
    // Read through optionalEnv by the caller so a value pasted with a trailing newline cannot produce an "Invalid URL".
    baseURL: options.baseURL,
    secret: options.secret,
    trustedOrigins: [services.appOrigin, services.scheduleOrigin].filter((origin): origin is string => origin !== undefined),

    user: { ...options.user, additionalFields: { ...termsFields, ...options.user.additionalFields } as U },
    session: options.session,
    databaseHooks: {
      ...options.databaseHooks,
      user: {
        ...options.databaseHooks?.user,
        create: {
          ...options.databaseHooks?.user?.create,
          // The before hook above has already refused any sign-up without the current version, so this path means
          // "agreed to TERMS_VERSION just now". `context.path` is the endpoint that made the user (as for sessions).
          before: async (created, context) => {
            const app = await options.databaseHooks?.user?.create?.before?.(created, context);
            if (app === false) return false;
            const stamp = context?.path === "/sign-up/email" ? { termsVersion: TERMS_VERSION, termsAcceptedAt: new Date() } : {};
            return { data: { ...created, ...(app && app !== true ? app.data : {}), ...stamp } };
          },
        },
      },
    },

    database: drizzleAdapter(options.db, {
      provider: "pg",
      // Hand the adapter the generated tables explicitly, so it maps to the
      // same definitions Drizzle uses rather than guessing by name.
      schema: options.schema,
    }),

    emailAndPassword: {
      enabled: true,
      // Required only once Resend is really on: turning it on earlier would lock every new account out,
      // including in development and e2e (outbox mode).
      requireEmailVerification: services.mail === "resend",
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 3600,
      sendResetPassword: mailOn ? async ({ user, url }) => send(resetPassword({ to: user.email, url })) : undefined,
    },

    emailVerification: {
      sendOnSignUp: mailOn,
      sendOnSignIn: mailOn,
      autoSignInAfterVerification: false,
      expiresIn: 86_400,
      // A sign-in refusal carries callbackURL "/": send the person back to the sign-in page with the notice.
      sendVerificationEmail: mailOn
        ? async ({ user, url }) => {
            const link = new URL(url);
            if (link.searchParams.get("callbackURL") === "/") link.searchParams.set("callbackURL", "/sign-in?confirmed=1");
            // Better Auth calls this outside its background-task wrapper: hand the send over so the response time doesn't reveal an unconfirmed account.
            const sent = send(verifyEmail({ to: user.email, url: link.toString() }));
            if (options.backgroundTask) {
              options.backgroundTask(sent.catch((error: unknown) => console.error("verification email failed", error)));
            } else {
              await sent;
            }
          }
        : undefined,
      // Better Auth awaits this and does not catch: a failed attach must not turn the confirmed click into a 500.
      afterEmailVerification: mailOn
        ? async (user) => {
            try {
              await options.onEmailVerified?.(user);
            } catch (error) {
              console.error("onEmailVerified failed", error);
            }
          }
        : undefined,
    },

    advanced: {
      crossSubDomainCookies: services.cookieDomain ? { enabled: true, domain: services.cookieDomain } : undefined,
      backgroundTasks: options.backgroundTask ? { handler: options.backgroundTask } : undefined,
    },

    rateLimit: {
      enabled: options.rateLimitEnabled,
      customRules: authRules(services.mail),
      customStorage: services.limits === "upstash" ? betterAuthStorage(options.limiter) : undefined,
    },

    // Typed as a tuple of the plugins that carry types (captcha adds none), so `auth.api` and the session keep them.
    plugins: [
      // Authenticator-app codes and backup codes. Setup runs through the app's own server actions
      // (lib/two-factor/), so its browser endpoints are closed (closed-paths.ts); only
      // verify-totp and verify-backup-code stay open for sign-in. The emailed code (otpOptions) exists only with mail on;
      // `period` is MINUTES, and the code is stored hashed.
      twoFactor({
        issuer: "Liminal Bloom",
        backupCodeOptions: { amount: 10 },
        otpOptions: mailOn
          ? { period: 5, allowedAttempts: 5, storeOTP: "hashed", sendOTP: async ({ user, otp }) => send(signInCode({ to: user.email, code: otp })) }
          : undefined,
      }),
      ...captchaPlugins(services, options.captchaVerifyURL),
      ...(options.plugins ?? ([] as unknown as P)),
    ] as unknown as [ReturnType<typeof twoFactor>, ...P],
  });
}
