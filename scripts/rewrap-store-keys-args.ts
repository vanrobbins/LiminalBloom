// The command line and key file of scripts/rewrap-store-keys.ts, as pure functions so they test without a database:
//   npm run keys:rewrap          move every stored key from REWRAP_FROM to REWRAP_TO (development)
//   npm run keys:rewrap:prod     the same on production (asks for a typed phrase)
// The two master keys are read from the git-ignored file `.keys.rewrap` (REWRAP_FROM=..., REWRAP_TO=...), never from arguments,
// so they stay out of shell history. Messages name the variable, never a value.

import { parse } from "dotenv";

export const REWRAP_FILE = ".keys.rewrap";
export const PROD_PHRASE = "rewrap production keys";

/** `--prod` or nothing; anything else is refused. */
export function parseArgs(argv: readonly string[]): { prod: boolean } | { error: string } {
  const unknown = argv.find((a) => a !== "--prod");
  return unknown ? { error: `Unknown argument ${unknown.startsWith("--") ? unknown : "(a value)"}. The keys come from ${REWRAP_FILE}; the only option is --prod.` } : { prod: argv.includes("--prod") };
}

function keyOf(name: string, value: string | undefined): Buffer | { error: string } {
  if (!value?.trim()) return { error: `${REWRAP_FILE} has no ${name}.` };
  const key = Buffer.from(value.trim(), "base64");
  return key.length === 32 ? key : { error: `${name} must be 32 bytes, base64 encoded; got ${key.length}.` };
}

/** Both keys from the file's text, or the one-line reason there are not. */
export function parseRewrapFile(text: string): { from: Buffer; to: Buffer } | { error: string } {
  const values = parse(text);
  const from = keyOf("REWRAP_FROM", values.REWRAP_FROM);
  if ("error" in from) return from;
  const to = keyOf("REWRAP_TO", values.REWRAP_TO);
  if ("error" in to) return to;
  if (from.equals(to)) return { error: "REWRAP_FROM and REWRAP_TO are the same key." };
  return { from, to };
}
