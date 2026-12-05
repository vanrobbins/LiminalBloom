// Better Auth server configuration.
//
// This file is the source of truth for authentication. The CLI reads it to
// generate the database tables (`npx auth generate --output packages/db/src/auth-schema.ts`), and the API route at
// app/api/auth/[...all]/route.ts hands every auth request to it.
//
// The policy both apps share (email verification, reset, emailed sign-in codes, Turnstile, limits, cookie domain,
// the composed hooks) is createAuth in packages/auth/src/create-auth.ts; this file adds what only this app has.
// Nothing imported statically here may use `server-only` (the CLI loads this file outside Next.js, where it
// throws): the mailer, limiter and outbox insert below are built lazily on first use.
//
// Server only. Never import this into a client component -- it holds the
// signing secret and a direct database connection. See proposal section 8.4.

import { passkey } from "@better-auth/passkey";
import { createAuth } from "@liminal-bloom/auth/create-auth";
import { sessionFields, userFields } from "@liminal-bloom/auth/fields";
import { servicesFromEnv } from "@liminal-bloom/services/config";
import type { Limiter } from "@liminal-bloom/services/limits";
import type { Mailer } from "@liminal-bloom/services/mail";
import { organization } from "better-auth/plugins";
import { after } from "next/server";

import * as authSchema from "@/db/auth-schema";
import { db } from "@/db";

import { storeForNewSession } from "./active-store";
import { beforeAuth } from "./auth-before";
import { passkeyRelyingParty, twoFactorAtFor } from "./auth-factors";
import { optionalEnv } from "./env";
import { onEmailVerified } from "./auth-verified";

/** Which outside services are on, from the environment (every one is off until its keys are set). */
export const services = servicesFromEnv(process.env);
for (const warning of services.warnings) console.warn(warning);

// Built on first use: limits/ and mail/ import `server-only`, which the Better Auth CLI cannot load.
let limiterPromise: Promise<Limiter> | undefined;
export const limiter: Limiter = {
  async limit(key, rule) {
    limiterPromise ??= import("@liminal-bloom/services/limits").then((m) => m.makeLimiter(services));
    return (await limiterPromise).limit(key, rule);
  },
  async peek(key, rule) {
    limiterPromise ??= import("@liminal-bloom/services/limits").then((m) => m.makeLimiter(services));
    return (await limiterPromise).peek(key, rule);
  },
};

let mailerPromise: Promise<Mailer> | undefined;
export const mailer: Mailer = {
  mode: services.mail,
  async send(mail) {
    mailerPromise ??= import("@liminal-bloom/services/mail").then((m) =>
      m.makeMailer(services, {
        limiter,
        // The e2e outbox: each mail is a `verification` row the tests read (e2e-mail:<address>).
        insertOutbox: async (row) => {
          await db.insert(authSchema.verification).values(row);
        },
      }),
    );
    return (await mailerPromise).send(mail);
  },
};

export const auth = createAuth({
  db,
  schema: authSchema,
  services,
  mailer,
  limiter,
  // The mail goes after the response, so a reset or sign-in answers in the same time whether or not the address exists.
  // Outside a request (tests, the CLI) there is no `after`: the promise just runs.
  backgroundTask: (promise) => {
    try {
      after(promise);
    } catch {
      void promise.catch(() => {});
    }
  },
  // Attach invitations and schedule shares to a freshly confirmed address (lib/invitations/attach.ts, plan-shares.ts).
  // One callback; createAuth only calls it with mail on. A failure in one must not stop the other.
  onEmailVerified,
  // The two sign-in verify routes answer 404 to a request that has a session (packages/auth sign-in-only.ts);
  // adding a passkey needs the password just before (lib/passkeys/add-gate.ts). createAuth composes both.
  hooks: { before: beforeAuth },
  // Read through optionalEnv so a value pasted into a dashboard with a
  // trailing newline cannot produce an "Invalid URL" build failure.
  baseURL: optionalEnv("BETTER_AUTH_URL"),
  secret: optionalEnv("BETTER_AUTH_SECRET"),

  // The fields are in packages/auth/src/fields.ts, with their comments; `input: false` on each.
  user: { additionalFields: userFields },
  session: { additionalFields: sessionFields },

  databaseHooks: {
    session: {
      create: {
        // Better Auth starts every session with no active store. Pick one, or /products and /welcome send
        // a returning member back and forth forever. The choice is the app's own (lib/active-store.ts:
        // the remembered store, else the first joined, else the company's first), written to
        // `activeStoreId`; `activeOrganizationId` is no longer used. Nothing updates it afterwards:
        // switching is lib/access/set-active-store.ts, which also writes `user.last_active_store_id`.
        // `context.path` is the endpoint that made the session (proved in A0).
        before: async (session, context) => ({
          data: {
            ...session,
            activeStoreId: await storeForNewSession(session.userId),
            twoFactorAt: twoFactorAtFor(context?.path),
          },
        }),
      },
    },
  },

  plugins: [
    // A passkey sign-in counts as a second factor only because the server demands user
    // verification (`userVerification: "required"`; the default "preferred" is one factor).
    passkey({
      rpName: "Liminal Bloom",
      ...passkeyRelyingParty(optionalEnv("BETTER_AUTH_URL")),
      authenticatorSelection: { userVerification: "required" },
      // When it last signed someone in, for Account (its table is db/schema/passkey-uses.ts). Imported inside
      // the hook: the Better Auth CLI loads this file outside Next.js, where the server-only chain throws.
      authentication: {
        afterVerification: async ({ clientData }) => {
          // A failure here only loses the "last used" time: it must not fail the sign-in.
          try {
            const { recordPasskeyUse } = await import("./passkeys/list");
            await recordPasskeyUse(String(clientData.id));
          } catch (error) {
            console.error("passkey last used not recorded", error);
          }
        },
      },
    }),
    // Each retail store is an organization: its own workspace, its own
    // members, its own data. This plugin owns the organization, member and
    // invitation tables from section 7, which is why products.store_id was
    // deliberately left out until now. See docs/DECISIONS.md.
    organization({
      disableOrganizationDeletion: true,
      schema: {
        // The app's own role (a role_definitions id). Better Auth's `role` is
        // left to Better Auth (DECISIONS 09-28). `input: false` so no request
        // can set it; only the app's own actions write it, with Drizzle.
        member: { additionalFields: { roleId: { type: "string", required: false, input: false } } },
        invitation: { additionalFields: { roleId: { type: "string", required: false, input: false } } },
      },
      organizationHooks: {
        // Every store gets its own encryption key, settings row and roles the
        // moment it exists, however it was created: the Server Action, or any
        // server code calling auth.api.createOrganization (Better Auth's own
        // browser endpoint is closed above). Proposal 8.1.
        //
        // Imported inside the hook: store-keys imports `server-only`, and the
        // Better Auth CLI loads this file outside Next.js, where that throws.
        // If the key cannot be made, the store is removed and the request
        // fails, so no store ever exists without one.
        afterCreateOrganization: async ({ organization }) => {
          const { giveStoreItsKey } = await import("./store-keys");
          await giveStoreItsKey(organization.id);
          // A store never exists without a time zone (DECISIONS "Time", 10-12).
          const { giveStoreSettings } = await import("./store-settings");
          try {
            await giveStoreSettings(organization.id);
          } catch (error) {
            const { removeStore } = await import("./store-keys");
            await removeStore(organization.id);
            throw error;
          }
          // The five built-in roles, and the creator as Store Manager (0.7.0).
          // Same rule: a store never exists without them.
          const { giveStoreItsRoles } = await import("./access/seed");
          const { giveStoreItsCatalog } = await import("./store-catalog");
          try {
            await giveStoreItsRoles(organization.id);
            // Its own catalog (0.7.3); a company store has it swapped for the company's.
            await giveStoreItsCatalog(organization.id);
          } catch (error) {
            const { removeStore } = await import("./store-keys");
            await removeStore(organization.id);
            throw error;
          }
        },
      },
    }),
  ],
});
