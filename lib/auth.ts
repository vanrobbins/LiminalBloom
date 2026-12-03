// Better Auth server configuration.
//
// This file is the source of truth for authentication. The CLI reads it to
// generate the database tables (`npx auth generate --output packages/db/src/auth-schema.ts`), and the API route at
// app/api/auth/[...all]/route.ts hands every auth request to it.
//
// Server only. Never import this into a client component -- it holds the
// signing secret and a direct database connection. See proposal section 8.4.

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { organization, twoFactor } from "better-auth/plugins";

import * as authSchema from "@/db/auth-schema";
import { db } from "@/db";

import { storeForNewSession } from "./active-store";
import { CLOSED_PATHS } from "./auth-closed-paths";
import { beforeAuth } from "./auth-before";
import { passkeyRelyingParty, twoFactorAtFor } from "./auth-factors";
import { optionalEnv } from "./env";

export const auth = betterAuth({
  disabledPaths: CLOSED_PATHS,
  // The two sign-in verify routes answer 404 to a request that has a session (lib/auth-sign-in-only.ts);
  // adding a passkey needs the password just before (lib/passkeys/add-gate.ts). Both are in lib/auth-before.ts.
  hooks: { before: beforeAuth },
  // Read through optionalEnv so a value pasted into a dashboard with a
  // trailing newline cannot produce an "Invalid URL" build failure.
  baseURL: optionalEnv("BETTER_AUTH_URL"),
  secret: optionalEnv("BETTER_AUTH_SECRET"),

  user: {
    additionalFields: {
      // The store this person used most recently, so signing in opens it
      // again. Set only by the session hook below, never by a request:
      // `input: false` stops a sign-up body from writing it. Not a foreign
      // key -- a stale value is caught by the membership check in
      // lib/active-store.ts. See docs/DECISIONS.md, 2026-09-29.
      lastActiveStoreId: { type: "string", required: false, input: false },
    },
  },

  session: {
    additionalFields: {
      // When this session last passed a second factor (an authenticator code, a backup code or a
      // passkey), set only by the hook below from the endpoint that made the session; `input: false`
      // so no request can write it. Null otherwise. Spec 0.7.1, 8.2.
      twoFactorAt: { type: "date", required: false, input: false },
      // The store this session works in, for everyone (spec 0.7.1, 4.3). Written only by the sign-in
      // hook above and the app's own switch (lib/access/set-active-store.ts); `input: false` so no
      // request can write it. Not a foreign key: a
      // stale value is caught by resolveAccess, as last_active_store_id is.
      activeStoreId: { type: "string", required: false, input: false },
    },
  },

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

  database: drizzleAdapter(db, {
    provider: "pg",
    // Hand the adapter the generated tables explicitly, so it maps to the
    // same definitions Drizzle uses rather than guessing by name.
    schema: authSchema,
  }),

  emailAndPassword: {
    enabled: true,
    // Email verification is required by section 3.1 but needs Resend and its
    // own API key. Turning it on before that exists would lock every new
    // account out, including during development. It goes in with the email work.
    requireEmailVerification: false,
  },

  plugins: [
    // Authenticator-app codes and backup codes. Setup runs through the app's own server actions
    // (lib/two-factor/), so its browser endpoints are closed (lib/auth-closed-paths.ts); only
    // verify-totp and verify-backup-code stay open for sign-in. Email codes need Resend, so they stay unused.
    twoFactor({ issuer: "Liminal Bloom", backupCodeOptions: { amount: 10 } }),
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
