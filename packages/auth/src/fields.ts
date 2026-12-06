// The additional fields both apps give Better Auth's user and session (0.8.4 spec 3.2). None is writable from a
// request (`input: false`); the app's own hooks and actions set them.

// The two terms columns on their own: createAuth adds them to whatever fields an app passes, so the sign-up stamp
// (packages/auth/src/create-auth.ts) always has somewhere to write.
export const termsFields = {
  // The terms version this person agreed to and when (0.8.10.5, packages/auth/src/terms.ts). Written only by the
  // sign-up stamp in createAuth and by /agree; `input: false` so no request can set it. Null = never agreed.
  termsVersion: { type: "string", required: false, input: false },
  termsAcceptedAt: { type: "date", required: false, input: false },
} as const;

export const userFields = {
  // The store this person used most recently, so signing in opens it
  // again. Set only by the session hook below, never by a request:
  // `input: false` stops a sign-up body from writing it. Not a foreign
  // key -- a stale value is caught by the membership check in
  // lib/active-store.ts. See docs/DECISIONS.md, 2026-09-29.
  lastActiveStoreId: { type: "string", required: false, input: false },
  ...termsFields,
} as const;

export const sessionFields = {
  // When this session last passed a second factor (an authenticator code, a backup code or a
  // passkey), set only by the hook below from the endpoint that made the session; `input: false`
  // so no request can write it. Null otherwise. Spec 0.7.1, 8.2.
  twoFactorAt: { type: "date", required: false, input: false },
  // The store this session works in, for everyone (spec 0.7.1, 4.3). Written only by the sign-in
  // hook above and the app's own switch (lib/access/set-active-store.ts); `input: false` so no
  // request can write it. Not a foreign key: a
  // stale value is caught by resolveAccess, as last_active_store_id is.
  activeStoreId: { type: "string", required: false, input: false },
} as const;
