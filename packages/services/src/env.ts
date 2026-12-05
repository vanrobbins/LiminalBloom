// Reading environment values safely (moved from the app's lib/env.ts; that file re-exports).
//
// Values arrive by being pasted into dashboards -- Vercel, Neon -- and pastes pick up whitespace.
// A single trailing newline on BETTER_AUTH_URL failed a production build with `Invalid URL`.

export type Env = Record<string, string | undefined>;

/** Trim whitespace, and strip quotes if they wrap the whole value. */
export function cleanEnv(value: string): string {
  const trimmed = value.trim();

  const isWrappedInQuotes =
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")));

  return isWrappedInQuotes ? trimmed.slice(1, -1).trim() : trimmed;
}
