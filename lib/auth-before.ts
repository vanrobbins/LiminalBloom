// The app's `hooks.before` for lib/auth.ts. createAuth composes it after its own checks (one middleware, since Better
// Auth takes a single one): the two sign-in verify routes refuse a request that has a session (packages/auth
// sign-in-only.ts, run in createAuth), and the passkey registration routes want the password just before
// (lib/passkeys/add-gate.ts).

import { requirePasskeyAddGrant } from "./passkeys/add-gate";

export const beforeAuth = requirePasskeyAddGrant;
