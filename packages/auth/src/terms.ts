// The one version of the Terms and the Privacy Policy that a person agrees to (0.8.10.5). Both apps import it. Bumping it
// is the only way to send everyone to /agree again: a signed-in person whose `user.terms_version` differs is asked once.
// `LEGAL_DRAFT` shows the "Draft, under review" note on /privacy, /terms and /security; Van sets it false after the
// placeholders are filled and the text is reviewed.

export const TERMS_VERSION = "2026-12-06";
export const LEGAL_DRAFT = true;

/**
 * Whether a stored version counts as agreed: the same or a later date (versions are ISO dates, so they compare as text).
 * A newer stored version (the other app deployed first) is not asked again; none, or an older one, is. Deploy both apps together on a bump.
 */
export const termsAgreed = (stored: string | null | undefined): boolean => stored != null && stored >= TERMS_VERSION;

/** What a sign-up body carries to agree to the current terms. Seeds and tests spread it into `auth.api.signUpEmail`. */
export const ACCEPT_TERMS = { acceptTerms: TERMS_VERSION };
