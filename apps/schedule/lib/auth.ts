// The schedule app's Better Auth instance: the same secret, database, cookie domain and policy as Liminal
// Bloom (createAuth in packages/auth), with no app plugins and no /api/auth route. Liminal Bloom owns sign-in,
// sign-up, verification and the cookies; this app only reads the session and signs out.
// Server only. Built on first use, so importing this file never reads the environment.

import { createAuth } from "@liminal-bloom/auth/create-auth";
import { sessionFields, userFields } from "@liminal-bloom/auth/fields";
import * as authSchema from "@liminal-bloom/db/auth-schema";
import { cleanEnv, servicesFromEnv } from "@liminal-bloom/services/config";
import type { ServicesConfig } from "@liminal-bloom/services/config";
import type { Limiter } from "@liminal-bloom/services/limits";
import type { Mailer } from "@liminal-bloom/services/mail";

import { getDb } from "./db";

/** The Liminal Bloom origin (BETTER_AUTH_URL): where sign-in, verification and the account live. */
export function liminalBloomUrl(): string {
  const url = cleanEnv(process.env.BETTER_AUTH_URL ?? "");
  if (url === "") throw new Error("BETTER_AUTH_URL is not set. Check .env.local locally, or the project's environment variables in Vercel.");
  return url;
}

let services: ServicesConfig | undefined;
export function getServices(): ServicesConfig {
  services ??= servicesFromEnv(process.env);
  return services;
}

// Built on first use: limits/ and mail/ import `server-only`, which the Better Auth CLI cannot load.
let limiterPromise: Promise<Limiter> | undefined;
export const limiter: Limiter = {
  async limit(key, rule) {
    limiterPromise ??= import("@liminal-bloom/services/limits").then((m) => m.makeLimiter(getServices()));
    return (await limiterPromise).limit(key, rule);
  },
  async peek(key, rule) {
    limiterPromise ??= import("@liminal-bloom/services/limits").then((m) => m.makeLimiter(getServices()));
    return (await limiterPromise).peek(key, rule);
  },
};

let mailerPromise: Promise<Mailer> | undefined;
export const mailer: Mailer = {
  get mode() {
    return getServices().mail;
  },
  async send(mail) {
    mailerPromise ??= import("@liminal-bloom/services/mail").then((m) =>
      m.makeMailer(getServices(), {
        limiter,
        // The e2e outbox: each mail is a `verification` row the tests read (e2e-mail:<address>).
        insertOutbox: async (row) => {
          await getDb().insert(authSchema.verification).values(row);
        },
      }),
    );
    return (await mailerPromise).send(mail);
  },
};

function build() {
  return createAuth({
    db: getDb(),
    schema: authSchema,
    services: getServices(),
    mailer,
    limiter,
    // No backgroundTask: mail (if any) is awaited. This app sends none from a request today.
    user: { additionalFields: userFields },
    session: { additionalFields: sessionFields },
    baseURL: cleanEnv(process.env.BETTER_AUTH_URL ?? "") || undefined,
    secret: cleanEnv(process.env.BETTER_AUTH_SECRET ?? "") || undefined,
  });
}

type Auth = ReturnType<typeof build>;
let auth: Auth | undefined;

/** The Better Auth instance (server only). */
export function getAuth(): Auth {
  auth ??= build();
  return auth;
}
