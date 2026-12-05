// The Better Auth policy both apps apply identically (scheduler spec §4). The instance itself stays in
// the app's lib/auth.ts until 0.8.4 designs the shared createAuth.
export { isClosedAuthPath, closedPaths, CLOSED_PATHS } from "./closed-paths";
export { passkeyRelyingParty, SECOND_FACTOR_PATHS, twoFactorAtFor } from "./factors";
export { refuseSessionOnSignInPath, SIGN_IN_ONLY_PATHS } from "./sign-in-only";
